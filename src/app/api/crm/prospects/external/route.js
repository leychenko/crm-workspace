import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual } from 'node:crypto';
import { CRMApiError, apiErrorResponse } from '@/lib/crm-server';
import { normalizeProspect, insertProspects } from '@/lib/prospects';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function validToken(supplied, expected) {
  if (!supplied || !expected || expected.length < 32) return false;
  const a = Buffer.from(supplied), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// For n8n, a server script or another trusted data source. Never call from a browser.
export async function POST(request) {
  try {
    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!validToken(token, process.env.CRM_IMPORT_API_KEY)) throw new CRMApiError('Немає дозволу на імпорт.', 401);
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new CRMApiError('Серверні ключі Supabase не налаштовано.', 503);
    const payload = await request.json().catch(() => { throw new CRMApiError('Очікується JSON.', 400); });
    const sourceRecords = Array.isArray(payload?.leads) ? payload.leads : [payload];
    if (!sourceRecords.length || sourceRecords.length > 100) throw new CRMApiError('Потрібно передати від 1 до 100 контактів.', 400);
    const rows = sourceRecords.map(item => normalizeProspect(item, { source: 'n8n', externalId: item.externalId }));
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const summary = await insertProspects(admin, rows);
    return Response.json(summary, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiErrorResponse(error); }
}
