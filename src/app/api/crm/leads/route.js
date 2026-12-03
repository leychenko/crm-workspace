import { apiErrorResponse, authorizeCRMRequest, normalizeLead, CRMApiError } from '@/lib/crm-server';

import { followUpPatch } from '@/lib/follow-up.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SOURCE_TABLES = [
  'syncai_ai_diagnostic_leads',
  'automation_leads',
  'leads',
];

const STATUS_RULES = {
  syncai_ai_diagnostic_leads: {
    field: 'lead_status',
    values: ['new', 'contacted', 'qualified', 'won', 'lost'],
  },
  automation_leads: {
    field: 'status',
    values: ['new', 'contacted', 'qualified', 'pilot', 'closed', 'spam'],
  },
  leads: {
    field: 'status',
    values: ['prospect', 'new', 'contacted', 'qualified', 'won', 'lost'],
  },
};

export async function GET(request) {
  try {
    const { admin } = await authorizeCRMRequest(request);

    const [diagnosticResult, automationResult, manualResult] = await Promise.all([
      admin
        .from('syncai_ai_diagnostic_leads')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
      admin
        .from('automation_leads')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
      // After migration_v9_prospect_fields.sql every new prospect has created_at.
      admin
        .from('leads')
        .select('*')
        .order('created_at', { ascending: false, nullsFirst: false })
        .limit(2000),
    ]);

    const failed = [
      ['syncai_ai_diagnostic_leads', diagnosticResult],
      ['automation_leads', automationResult],
      ['leads', manualResult],
    ].find(([, result]) => result.error);

    if (failed) {
      console.error(`[CRM] Read failed for ${failed[0]}:`, failed[1].error.message);
      throw new CRMApiError(`Не вдалося прочитати ${failed[0]}. Перевірте назву таблиці та права Service Role.`, 503);
    }

    const items = [
      ...(diagnosticResult.data || []).map((row) => normalizeLead('syncai_ai_diagnostic_leads', row)),
      ...(automationResult.data || []).map((row) => normalizeLead('automation_leads', row)),
      ...(manualResult.data || []).map((row) => normalizeLead('leads', row)),
    ].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    return Response.json(
      {
        items,
        totals: {
          all: items.length,
          diagnostic: diagnosticResult.data?.length || 0,
          automation: automationResult.data?.length || 0,
          manual: manualResult.data?.length || 0,
        },
        syncedAt: new Date().toISOString(),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request) {
  try {
    const { admin } = await authorizeCRMRequest(request);
    let body;
    try {
      body = await request.json();
    } catch {
      throw new CRMApiError('Некоректний JSON запиту.', 400);
    }

    const { sourceTable, id, status, action, at } = body || {};
    if (!SOURCE_TABLES.includes(sourceTable) || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
      throw new CRMApiError('Некоректне джерело або ID ліда.', 400);
    }

    const rule = STATUS_RULES[sourceTable];
    if (status !== undefined ? !rule.values.includes(status) || action !== undefined : !['sent','schedule','clear'].includes(action)) {
      throw new CRMApiError('Недопустимий статус або дія follow-up.', 400);
    }
    const { data: current, error: readError } = await admin.from(sourceTable).select('*').eq('id', id).maybeSingle();
    if (readError) throw new CRMApiError('Не вдалося прочитати лід.', 503);
    if (!current) throw new CRMApiError('Лід не знайдено.', 404);
    const available = Object.hasOwn(current, 'follow_up_at') && Object.hasOwn(current, 'last_contact_at');
    if (!available && action) throw new CRMApiError('Спочатку виконайте supabase/migration_v6_follow_up.sql.', 409);
    let values;
    try {
      values = available ? followUpPatch(current, rule.field, {status, action, at}) : { [rule.field]: status };
    } catch (error) { throw new CRMApiError(error.message, 400); }
    if (sourceTable === 'syncai_ai_diagnostic_leads') values.updated_at = new Date().toISOString();

    const { data, error } = await admin
      .from(sourceTable)
      .update(values)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      console.error(`[CRM] Status update failed for ${sourceTable}:`, error.message);
      throw new CRMApiError('Не вдалося оновити статус. Перевірте обмеження таблиці.', 400);
    }
    if (!data) throw new CRMApiError('Лід не знайдено або він уже недоступний.', 404);

    return Response.json(
      { item: normalizeLead(sourceTable, data), updatedAt: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
