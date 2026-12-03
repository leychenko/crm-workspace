import { apiErrorResponse, authorizeCRMRequest, CRMApiError } from '@/lib/crm-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function enrichClient(admin, row) {
  const base = {
    ...row,
    chat_id: String(row.chat_id),
    email: row.email || null,
    phone: null,
    last_sign_in_at: null,
    auth_user_linked: Boolean(row.site_user_id),
    auth_user_found: false,
    never_opened: false,
    activity_unknown: Boolean(row.site_user_id),
  };

  // public.clients has site_user_id, while phone and last_sign_in_at live in auth.users.
  // A missing link is shown as unknown, never falsely labelled as a new/unopened account.
  if (!row.site_user_id) return base;

  try {
    const { data, error } = await admin.auth.admin.getUserById(String(row.site_user_id));
    if (error || !data?.user) return base;
    const authUser = data.user;
    const lastSignIn = authUser.last_sign_in_at || null;
    return {
      ...base,
      email: base.email || authUser.email || null,
      phone: authUser.phone || null,
      last_sign_in_at: lastSignIn,
      auth_user_found: true,
      never_opened: !lastSignIn,
      activity_unknown: false,
    };
  } catch (error) {
    console.error('[CRM] Auth user enrichment failed:', error?.message || error);
    return base;
  }
}

async function mapWithConcurrency(items, limit, mapper) {
  const output = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      output[index] = await mapper(items[index]);
    }
  });
  await Promise.all(workers);
  return output;
}

export async function GET(request) {
  try {
    const { admin } = await authorizeCRMRequest(request);
    // Read only the customer-facing columns that exist in the inspected public.clients schema.
    // Phone and last_sign_in_at are enriched from auth.users through site_user_id.
    const { data, error, count } = await admin
      .from('clients')
      .select('chat_id,first_name,username,plan_status,trial_ends_at,sub_ends_at,created_at,email,site_user_id,bot_state', { count: 'exact' })
      .order('created_at', { ascending: false })
      .limit(1000);

    if (error) {
      console.error('[CRM] BrokerAudit clients read failed:', error.message);
      throw new CRMApiError(`Не вдалося прочитати public.clients: ${error.message}`, 503);
    }

    const clients = await mapWithConcurrency(data || [], 8, (row) => enrichClient(admin, row));

    return Response.json(
      {
        clients,
        total: count ?? clients.length,
        returned: clients.length,
        source: 'public.clients',
        syncedAt: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
