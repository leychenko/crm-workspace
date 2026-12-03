import { apiErrorResponse, authorizeCRMRequest, CRMApiError } from '@/lib/crm-server';
import { normalizeProspect } from '@/lib/prospects';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const { admin } = await authorizeCRMRequest(request);
    const raw = await request.json().catch(() => { throw new CRMApiError('Потрібен JSON.', 400); });
    const prospect = normalizeProspect(raw, { source: 'manual' });
    const { error } = await admin.from('leads').insert(prospect);
    if (error) {
      console.error('[CRM] Manual prospect failed:', error.message);
      throw new CRMApiError('Не вдалося додати контакт. Виконай supabase/migration_v9_prospect_fields.sql.', 503);
    }
    return Response.json({ id: prospect.id, company: prospect.company }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiErrorResponse(error); }
}
