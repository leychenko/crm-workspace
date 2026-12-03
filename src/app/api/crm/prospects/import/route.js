import { apiErrorResponse, authorizeCRMRequest, CRMApiError } from '@/lib/crm-server';
import { csvRows, csvToProspect, insertProspects } from '@/lib/prospects';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request) {
  try {
    const { admin } = await authorizeCRMRequest(request);
    const body = await request.json().catch(() => { throw new CRMApiError('Потрібен JSON із текстом CSV.', 400); });
    if (typeof body?.csvText !== 'string') throw new CRMApiError('Вибери CSV-файл.', 400);
    const csv = csvRows(body.csvText);
    const invalid = [], rows = [];
    csv.forEach(raw => {
      try { rows.push(csvToProspect(raw, body.filename || '')); }
      catch (error) { invalid.push({ rowNumber: raw.rowNumber, reason: error.message }); }
    });
    // Fail the whole import if any records are invalid. Avoid partial/accidental loss of leads.
    if (invalid.length) return Response.json({ error: 'Деякі рядки потребують виправлення.', invalid, total: csv.length }, { status: 422 });
    const summary = await insertProspects(admin, rows, { preview: body.preview === true });
    return Response.json(summary, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return apiErrorResponse(error); }
}
