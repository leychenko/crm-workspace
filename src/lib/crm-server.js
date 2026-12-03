import { createClient } from '@supabase/supabase-js';

export class CRMApiError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = 'CRMApiError';
    this.status = status;
  }
}

const authOptions = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};

function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceKey) {
    throw new CRMApiError(
      'На сервері не налаштовані NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY або SUPABASE_SERVICE_ROLE_KEY.',
      503,
    );
  }

  return { url, anonKey, serviceKey };
}

export async function authorizeCRMRequest(request) {
  const { url, anonKey, serviceKey } = getSupabaseConfig();
  const authorization = request.headers.get('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';

  if (!token) throw new CRMApiError('Потрібно увійти в систему.', 401);

  const authClient = createClient(url, anonKey, authOptions);
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData?.user) {
    throw new CRMApiError('Сесія недійсна або завершилася. Увійдіть повторно.', 401);
  }

  const admin = createClient(url, serviceKey, authOptions);
  const { data: roles, error: roleError } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', authData.user.id);

  if (roleError) {
    console.error('[CRM] Could not verify user_roles:', roleError.message);
    throw new CRMApiError(
      'Не вдалося перевірити роль у public.user_roles. Перевірте структуру таблиці та доступ Service Role.',
      503,
    );
  }

  if (!(roles || []).some((item) => item.role === 'super_admin')) {
    throw new CRMApiError('Доступ до CRM дозволений лише користувачам із роллю super_admin.', 403);
  }

  return { admin, user: authData.user };
}

export function apiErrorResponse(error) {
  const status = error instanceof CRMApiError ? error.status : 500;
  if (!(error instanceof CRMApiError)) console.error('[CRM API]', error);
  return Response.json(
    { error: error instanceof CRMApiError ? error.message : 'Внутрішня помилка CRM API.' },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

export function normalizeLead(sourceTable, row) {
  const isDiagnostic = sourceTable === 'syncai_ai_diagnostic_leads';
  const isAutomation = sourceTable === 'automation_leads';

  const name = row.name || row.company || 'Без назви';
  const contactValue = isDiagnostic
    ? row.contact_value
    : isAutomation
      ? (row.email || row.contact)
      : (row.email || row.phone || row.contact);

  return {
    id: row.id,
    sourceTable,
    sourceType: isDiagnostic ? 'ai_diagnostic' : isAutomation ? 'automation_form' : 'outbound',
    sourceLabel: isDiagnostic ? 'AI-діагностика' : isAutomation ? 'Форма автоматизації' : row.source === 'csv_import' ? 'Імпорт CSV' : row.source === 'n8n' ? 'Автоімпорт' : 'Ручний лід',
    name,
    company: row.company || null,
    contactMethod: row.contact_method || (row.email ? 'email' : row.contact ? 'contact' : null),
    contactValue: contactValue || null,
    email: row.email || (isDiagnostic && row.contact_method === 'email' ? row.contact_value : null),
    phone: row.phone || (isDiagnostic && row.contact_method === 'phone' ? row.contact_value : null),
    priority: row.priority || null,
    city: row.city || null,
    notes: row.notes || null,
    details: row.details || null,
    locale: row.locale || null,
    qualification: row.qualification || null,
    status: (isDiagnostic ? row.lead_status : row.status) || 'new',
    sourceValue: row.source || null,
    referrer: row.referrer || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
    diagnosis: row.diagnosis || null,
    answers: row.answers || null,
    utm: row.utm || null,
    website: row.website || null,
    industry: row.industry || row.business_type || null,
    mainProblem: row.main_problem || null,
    operationVolume: row.operation_volume || null,
    consentAt: row.consent_at || null,
    followUpAt: row.follow_up_at || null,
    lastContactAt: row.last_contact_at || null,
    followUpAvailable: Object.hasOwn(row, 'follow_up_at') && Object.hasOwn(row, 'last_contact_at'),
  };
}
