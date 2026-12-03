import { createHash } from 'node:crypto';
import { CRMApiError } from '@/lib/crm-server';

export const PROSPECT_STATUSES = ['prospect', 'new', 'contacted', 'qualified', 'won', 'lost'];
export const PROSPECT_FIELDS = ['id','name','company','email','phone','contact','city','industry','website','priority','notes','details','source','external_key','status','created_at','updated_at'];
const trim = (v, length = 2000) => String(v ?? '').trim().slice(0, length);
const validEmail = v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function normalizedWebsite(website) {
  if (!website) return '';
  try {
    const url = new URL(website.startsWith('http') ? website : `https://${website}`);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    return url.hostname.toLowerCase().replace(/^www\./,'');
  } catch { return ''; }
}

export function csvRows(text) {
  if (typeof text !== 'string' || text.length > 1_500_000) throw new CRMApiError('CSV завеликий (максимум 1,5 МБ).', 413);
  const input = text.replace(/^\uFEFF/, '');
  // RFC 4180 parser: supports commas, quotes, doubled quotes and multiline message cells.
  const data = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i++; }
      else if (!cell || quoted) quoted = !quoted;
      else cell += '"';
    } else if (c === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && input[i + 1] === '\n') i++;
      row.push(cell); if (row.some(x => x.trim())) data.push(row);
      row = []; cell = '';
    } else cell += c;
  }
  if (quoted) throw new CRMApiError('CSV містить незакриті лапки.', 400);
  row.push(cell); if (row.some(x => x.trim())) data.push(row);
  if (data.length < 2) throw new CRMApiError('CSV порожній або не містить даних.', 400);
  const headers = data.shift().map(s => s.trim().replace(/^\uFEFF/, ''));
  if (!headers.includes('Компания')) throw new CRMApiError('Цей імпорт очікує стовпець "Компания". Завантаж CSV зі списком потенційних клієнтів.', 400);
  if (data.length > 1000) throw new CRMApiError('Максимум 1000 компаній за один імпорт.', 400);
  return data.map((values, rowIndex) => ({
    rowNumber: rowIndex + 2,
    ...Object.fromEntries(headers.map((header, index) => [header, values[index] || '']))
  }));
}

function digestKey(item, explicitId = '') {
  const company = trim(item.company, 300).toLowerCase().replace(/\s+/g, ' ');
  const website = normalizedWebsite(item.website);
  const email = trim(item.email, 254).toLowerCase();
  const phone = trim(item.phone, 40).replace(/[^\d+]/g, '');
  const basis = explicitId ? `id:${explicitId}` : website ? `web:${website}` : email ? `email:${email}` : phone ? `phone:${phone}` : `company:${company}:${trim(item.city, 100).toLowerCase()}`;
  return createHash('sha256').update(`crm-prospect-v1:${basis}`).digest('hex');
}

export function csvToProspect(row, filename = '') {
  const details = {
    csv_id: trim(row.ID, 50),
    original_status: trim(row['Статус'], 100),
    public_fact: trim(row['Публичный факт'], 5000),
    hypothesis: trim(row['Гипотеза (не факт)'], 5000),
    pilot: trim(row['Пилот'], 4000),
    validation_question: trim(row['Вопрос для проверки'], 4000),
    recommended_channel: trim(row['Реком. канал'], 300),
    contact_source: trim(row['Источник контакта'], 2000),
    outreach_reason: trim(row['Повод для обращения'], 4000),
    outreach_message: trim(row['Готовое сообщение (укр.)'], 10000),
    client_reply: trim(row['Ответ клиента'], 10000),
    next_step: trim(row['Следующий шаг'], 1000),
    checked_at: trim(row['Проверено'], 50),
    import_filename: trim(filename, 180)
  };
  return normalizeProspect({
    company: row['Компания'], name: row['Компания'], industry: row['Ниша'], city: row['Город'],
    email: row.Email, phone: row['Телефон'], website: row['Сайт'],
    priority: row['Приоритет'], notes: row['Следующий шаг'], details,
    status: 'prospect', source: 'csv_import'
  });
}

export function normalizeProspect(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new CRMApiError('Некоректний запис клієнта.', 400);
  const company = trim(raw.company, 300);
  const name = trim(raw.name, 200) || company;
  const email = trim(raw.email, 254).toLowerCase();
  const phone = trim(raw.phone, 40);
  const website = trim(raw.website, 500);
  const city = trim(raw.city, 150);
  const industry = trim(raw.industry, 250);
  const status = trim(raw.status, 35) || 'prospect';
  const priority = trim(raw.priority, 15).toUpperCase();
  const details = raw.details && typeof raw.details === 'object' && !Array.isArray(raw.details) ? raw.details : {};
  if (!company && !name) throw new CRMApiError('Потрібна назва компанії або контактної особи.', 400);
  if (email && !validEmail(email)) throw new CRMApiError(`Некоректний email: ${email}`, 400);
  if (!email && !phone && !website) throw new CRMApiError(`Для ${company || name} потрібен email, телефон або сайт.`, 400);
  if (!PROSPECT_STATUSES.includes(status)) throw new CRMApiError('Недопустимий статус.', 400);
  if (priority && !['A', 'B', 'C'].includes(priority)) throw new CRMApiError('Пріоритет може бути A, B або C.', 400);
  const source = options.source || trim(raw.source, 35) || 'manual';
  const externalId = trim(options.externalId || raw.externalId, 160);
  // Only external/imported contacts receive deterministic idempotency keys. Manual additions are separate contacts.
  const externalKey = ['csv_import', 'api', 'n8n'].includes(source) ? digestKey({ company, website, email, phone, city }, externalId) : null;
  return {
    id: crypto.randomUUID(), company: company || name, name,
    contact: email || phone || website, email: email || null, phone: phone || null,
    website: website || null, city: city || null, industry: industry || null,
    priority: priority || null, status, source, notes: trim(raw.notes, 5000) || null,
    details, external_key: externalKey, created_at: new Date().toISOString(), updated_at: new Date().toISOString()
  };
}

export async function insertProspects(admin, rows, { preview = false } = {}) {
  if (!Array.isArray(rows) || rows.length > 1000) throw new CRMApiError('Некоректна кількість записів.', 400);
  const keys = rows.map(row => row.external_key).filter(Boolean);
  let existing = new Set();
  if (keys.length) {
    const { data, error } = await admin.from('leads').select('external_key').in('external_key', keys);
    if (error) throw new CRMApiError('Не вдалося перевірити дублі у public.leads. Спочатку виконай supabase/migration_v9_prospect_fields.sql.', 503);
    existing = new Set((data || []).map(item => item.external_key));
  }
  const seen = new Set();
  const unique = [], duplicated = [];
  for (const row of rows) {
    if (row.external_key && (seen.has(row.external_key) || existing.has(row.external_key))) duplicated.push(row);
    else { unique.push(row); if (row.external_key) seen.add(row.external_key); }
  }
  if (preview) return { total: rows.length, wouldAdd: unique.length, duplicates: duplicated.length, sample: unique.slice(0, 5).map(({ company, email, phone, priority, city }) => ({ company, email, phone, priority, city })) };
  if (!unique.length) return { total: rows.length, added: 0, duplicates: rows.length };
  // INSERT with duplicate ignoring is safe under concurrent n8n/import retries; never overwrite CRM edits or statuses.
  const { data, error } = await admin.from('leads').upsert(unique, { onConflict: 'external_key', ignoreDuplicates: true }).select('id');
  if (error) {
    console.error('[CRM] insertProspects:', error.message);
    throw new CRMApiError('Збереження не вдалося. Спочатку виконай supabase/migration_v9_prospect_fields.sql і перевір права.', 503);
  }
  const added = (data || []).length;
  return { total: rows.length, added, duplicates: rows.length - added };
}
