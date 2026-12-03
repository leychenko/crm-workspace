'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FollowUpBadge, FollowUpPanel } from './FollowUp';
import { followUpDue, prioritizeFollowUps } from '@/lib/follow-up.mjs';
import {
  Activity, AlertTriangle, ArrowRight, ArrowUpRight, BarChart3, Building2, CalendarDays,
  BriefcaseBusiness, Check, CheckCircle2, ChevronDown, ChevronRight, CircleAlert, Clock3,
  Database, FileText, FileUp, Plus, Filter, Flame, Gauge, LayoutDashboard, Layers, LoaderCircle, LogOut,
  Mail, Menu, MessageCircle, PieChart, Phone, RefreshCw, Search, ShieldCheck, Sparkles, Bell, Grid3X3, GitBranch, KanbanSquare, Settings2, Keyboard,
  TrendingUp, Users, UserRound, Wallet, Workflow, X, Zap, Copy, History,
} from 'lucide-react';
import { isConfigured, supabase } from '@/lib/supabase';
import { ReferenceOverview, ReferenceFunnel, ReferenceCampaigns, ReferenceCohorts } from './ReferenceScreens';
import { companyGroupKey, companyGroupCounts } from '@/lib/company-groups.mjs';

const STATUS_LABELS = {
  prospect: 'Не звертались',
  new: 'Новий',
  contacted: 'Зв’язалися',
  qualified: 'Спілкуємось',
  pilot: 'Пілот',
  won: 'Клієнт',
  closed: 'Закрито',
  lost: 'Втрачено',
  spam: 'Спам',
};

const STATUS_TONES = {
  prospect: 'blue',
  new: 'amber',
  contacted: 'cyan',
  qualified: 'purple',
  pilot: 'amber',
  won: 'green',
  closed: 'slate',
  lost: 'rose',
  spam: 'slate',
};

const SOURCE_OPTIONS = [
  { value: 'all', label: 'Усі джерела' },
  { value: 'syncai_ai_diagnostic_leads', label: 'AI-діагностика' },
  { value: 'automation_leads', label: 'Форма автоматизації' },
  { value: 'leads', label: 'Ручні ліди' },
];

const STATUS_OPTIONS = {
  syncai_ai_diagnostic_leads: ['new', 'contacted', 'qualified', 'won', 'lost'],
  automation_leads: ['new', 'contacted', 'qualified', 'pilot', 'closed', 'spam'],
  leads: ['prospect', 'new', 'contacted', 'qualified', 'won', 'lost'],
};

function clientName(client) {
  return client.first_name || (client.username ? `@${client.username}` : `Клієнт ${client.chat_id}`);
}

function clientPlan(client) {
  const value = String(client.plan_status || 'unknown').toLowerCase();
  const labels = { pro: 'PRO', trial: 'TRIAL', free: 'FREE', business: 'BUSINESS', expired: 'EXPIRED', enterprise: 'ENTERPRISE' };
  return labels[value] || value.toUpperCase();
}

function clientAccess(client) {
  if (client.bot_state && client.bot_state !== 'normal') return { label: 'Обмежений', tone: 'rose' };
  const expiry = client.sub_ends_at || client.trial_ends_at;
  if (!expiry) return { label: 'Без дати', tone: 'slate' };
  return new Date(expiry).getTime() >= Date.now()
    ? { label: 'Активний', tone: 'green' }
    : { label: 'Завершився', tone: 'rose' };
}

function clientActivity(client) {
  if (client.never_opened) return { label: 'Ще не заходив', tone: 'new' };
  if (client.last_sign_in_at) return { label: formatDate(client.last_sign_in_at), tone: 'seen' };
  if (client.auth_user_linked && !client.auth_user_found) return { label: 'Не вдалося перевірити', tone: 'unknown' };
  return { label: 'Немає вебакаунта', tone: 'unknown' };
}

function brokerClientStatus(client) {
  if (client.never_opened) return { label: 'Новий · ще не входив', tone: 'new' };
  if (client.auth_user_linked && !client.auth_user_found) return { label: 'Не вдалося перевірити', tone: 'unknown' };
  if (!client.site_user_id) return { label: 'Немає вебакаунта', tone: 'unknown' };
  const access = clientAccess(client);
  return { label: access.label, tone: access.tone };
}

function numberValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatNumber(value) {
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 }).format(numberValue(value));
}

function usagePercent(used, limit) {
  const max = numberValue(limit);
  if (max <= 0) return 0;
  return Math.min(100, Math.max(0, (numberValue(used) / max) * 100));
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
}

function initials(value) {
  return String(value || 'CRM').trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();
}

function safeObject(value) {
  if (!value) return {};
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

// The full original category stays visible in the contact card/table.
// Navigation deliberately uses only the curated group keys, not raw CSV niche strings.
function companyDirection(lead) {
  const details = safeObject(lead?.details);
  const raw = lead?.industry || details.company_type || details.business_type || details.industry || details.category || '';
  return String(raw).replace(/\s+/g, ' ').trim() || 'Без типу компанії';
}

function getStatusLabel(status) {
  return STATUS_LABELS[status] || status || 'Новий';
}

function getStatusTone(status) {
  return STATUS_TONES[status] || 'slate';
}

function statusOptionsFor(lead) {
  const options = STATUS_OPTIONS[lead.sourceTable] || STATUS_OPTIONS.leads;
  return options.includes(lead.status) ? options : [lead.status, ...options];
}

async function requestLeads(token) {
  const response = await fetch('/api/crm/leads', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Не вдалося завантажити ліди.');
  return result;
}

async function requestClients(token) {
  const response = await fetch('/api/crm/clients', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Не вдалося завантажити клієнтів BrokerAudit.');
  return result;
}

function StatusPill({ status }) {
  return <span className={`crm-status crm-status-${getStatusTone(status)}`}><i />{getStatusLabel(status)}</span>;
}

function QualificationPill({ value, priority }) {
  if (priority && !value) return <span className={`crm-qualification crm-priority-${priority.toLowerCase()}`}>{priority} · пріоритет</span>;
  if (!value) return <span className="crm-qualification crm-qualification-none">Не оцінено</span>;
  const label = value === 'hot' ? 'HOT' : value === 'warm' ? 'WARM' : value === 'cold' ? 'COLD' : value.toUpperCase();
  return <span className={`crm-qualification crm-qualification-${value}`}><i />{label}</span>;
}

function SourcePill({ lead }) {
  const icon = lead.sourceTable === 'syncai_ai_diagnostic_leads'
    ? <Sparkles size={13} />
    : lead.sourceTable === 'automation_leads'
      ? <Zap size={13} />
      : <Database size={13} />;
  return <span className={`crm-source crm-source-${lead.sourceType}`}>{icon}{lead.sourceLabel}</span>;
}

function GlassIcon({ children, tone = 'violet' }) {
  return <span className={`crm-glass-icon crm-glass-icon-${tone}`}>{children}</span>;
}

function KpiSparkline({ tone = 'blue' }) {
  return <svg className={`crm-kpi-sparkline crm-kpi-sparkline-${tone}`} viewBox="0 0 94 30" aria-hidden="true"><path d="M2 23 C12 23 12 15 22 17 S34 25 43 15 S56 18 65 10 S79 12 92 3" /></svg>;
}

function AuthPanel({ onLogin, busy, error }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <main className="crm-auth-screen">
      <div className="crm-auth-orb crm-auth-orb-one" />
      <div className="crm-auth-orb crm-auth-orb-two" />
      <section className="crm-auth-card">
        <div className="crm-brand-mark"><img src="/client-workspace-mark.png" alt="Client Workspace"/><div><strong>CLIENT</strong><b>WORKSPACE</b><small>CRM PLATFORM</small></div></div>
        <div className="crm-auth-chip"><ShieldCheck size={13} /> Захищений доступ адміністратора</div>
        <h1>Вітаємо знову</h1>
        <p>Увійдіть, щоб переглядати клієнтів BrokerAudit, заявки SyncAI та аналітику обох напрямів.</p>
        <form onSubmit={(event) => { event.preventDefault(); onLogin(email, password); }}>
          <label className="crm-field"><span>Робочий email</span><input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="admin@broker-ai.pro" /></label>
          <label className="crm-field"><span>Пароль</span><input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Ваш пароль" /></label>
          {error && <div className="crm-error"><CircleAlert size={16} />{error}</div>}
          <button className="crm-primary-button crm-auth-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle className="crm-spin" size={17} /> : <ArrowRight size={17} />} Увійти до CRM</button>
        </form>
        <div className="crm-auth-foot"><ShieldCheck size={14} /> Доступ перевіряється сервером через роль super_admin</div>
      </section>
    </main>
  );
}

function CopyValue({ value, label = 'Копіювати' }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }
  return <button type="button" className="crm-copy-button" onClick={copy} title={label} aria-label={label}>
    {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Скопійовано' : label}
  </button>;
}

// Human-readable view of the original form answers. Values in Supabase are never changed.
const FORM_QUESTION_LABELS = {
  urgency: 'Терміновість', daily_time: 'Скільки часу займає щодня',
  pain_point: 'Головна складність', main_process: 'Основний процес',
  business_type: 'Тип бізнесу', current_tools: 'Поточні інструменти',
  decision_role: 'Роль у прийнятті рішення', pain_category: 'Категорія проблеми',
  process_volume: 'Обсяг процесу', desired_outcome: 'Бажаний результат',
  company_type: 'Тип компанії', company_name: 'Компанія', email: 'Email',
  phone: 'Телефон', name: 'Контактна особа', website: 'Сайт',
  contact_method: 'Спосіб зв’язку', number_of_employees: 'Кількість працівників',
  industry: 'Сфера діяльності', volume: 'Обсяг роботи', team_size: 'Розмір команди',
  frequency: 'Частота', budget: 'Бюджет', location: 'Розташування',
  pain: 'Проблема', goal: 'Мета', outcome: 'Очікуваний результат',
  tools: 'Інструменти', processes: 'Процеси', notes: 'Коментар',
};
const FORM_VALUE_LABELS = {
  unknown: 'Не вказано', unspecified: 'Не вказано', not_sure: 'Ще не визначилися',
  half_day: 'Пів дня', full_day: 'Увесь день', couple_hours: 'Кілька годин',
  one_hour: 'Близько години', less_than_hour: 'Менше години',
  manual_transfer: 'Ручне перенесення даних', manual_work: 'Ручна робота',
  speed: 'Прискорити роботу', save_time: 'Заощадити час',
  accuracy: 'Менше помилок', automation: 'Автоматизація',
  owner: 'Власник', manager: 'Менеджер', employee: 'Працівник',
  urgent: 'Терміново', high: 'Висока', medium: 'Середня', low: 'Низька',
  immediately: 'Якнайшвидше', this_week: 'Цього тижня', this_month: 'Цього місяця',
  yes: 'Так', no: 'Ні', true: 'Так', false: 'Ні',
};
function formQuestionLabel(key) {
  const raw = String(key ?? '');
  const normalized = raw.trim().replace(/[\s-]+/g, '_').toLowerCase();
  return FORM_QUESTION_LABELS[normalized] || raw.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}
function formAnswerLabel(value) {
  if (Array.isArray(value)) return value.map(formAnswerLabel).join(' · ');
  if (value && typeof value === 'object') return Object.entries(value).map(([key,item]) => `${formQuestionLabel(key)}: ${formAnswerLabel(item)}`).join(' · ');
  if (typeof value === 'boolean') return value ? 'Так' : 'Ні';
  const text = String(value ?? '').trim();
  const key = text.toLowerCase();
  if (FORM_VALUE_LABELS[key]) return FORM_VALUE_LABELS[key];
  // Keep exact freeform user text. Unknown technical codes stay readable.
  return /^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(text) ? text.replaceAll('_', ' ') : text;
}
function FormAnswers({ entries, compact = false }) {
  if (!entries.length) return <p className="crm-muted-note">Збережених відповідей немає.</p>;
  return <div className={`crm-answer-grid crm-answer-grid-modern crm-form-answer-grid ${compact ? 'crm-form-answer-preview' : ''}`}>
    {entries.map(([key, value]) => <div className="crm-form-answer" key={key}>
      <span>{formQuestionLabel(key)}</span>
      <strong title={typeof value === 'string' ? value : undefined}>{formAnswerLabel(value)}</strong>
    </div>)}
  </div>;
}

function LeadDetails({ lead, onClose, onStatusChange, onFollowUp, now, busy }) {
  const [activeTab, setActiveTab] = useState('overview');
  useEffect(() => { setActiveTab('overview'); }, [lead?.id, lead?.sourceTable]);
  if (!lead) return null;
  const diagnosis = safeObject(lead.diagnosis);
  const answers = safeObject(lead.answers);
  const research = safeObject(lead.details);
  const isProspect = lead.sourceTable === 'leads';
  const answerEntries = Object.entries(answers).filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '');
  const options = statusOptionsFor(lead);
  const email = lead.email || (lead.contactMethod === 'email' ? lead.contactValue : '');
  const phone = lead.phone || (lead.contactMethod === 'phone' ? lead.contactValue : '');

  return (
    <div className="crm-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="crm-detail-modal crm-lead-detail-modal" role="dialog" aria-modal="true" aria-label="Картка потенційного клієнта">
        <header className="crm-detail-header crm-detail-header-modern">
          <div className="crm-detail-identity"><span className="crm-avatar crm-avatar-large">{initials(lead.name)}</span><div><div className="crm-detail-eyebrow">КАРТКА ПОТЕНЦІЙНОГО КЛІЄНТА</div><h2>{lead.name}</h2><p>{lead.company || lead.industry || 'Компанія не вказана'}</p></div></div>
          <div className="crm-detail-header-actions"><QualificationPill value={lead.qualification} priority={lead.priority} /><StatusPill status={lead.status} /><button className="crm-icon-button" onClick={onClose} aria-label="Закрити"><X size={19} /></button></div>
        </header>
        <div className="crm-detail-tabs" role="tablist" aria-label="Розділи картки клієнта">
          <button className={activeTab === 'overview' ? 'active' : ''} onClick={() => setActiveTab('overview')}><UserRound size={16}/>Огляд</button>
          {isProspect ? <button className={activeTab === 'research' ? 'active' : ''} onClick={() => setActiveTab('research')}><FileText size={16}/>Досьє та скрипт</button> : <button className={activeTab === 'diagnosis' ? 'active' : ''} onClick={() => setActiveTab('diagnosis')}><Sparkles size={16}/>Діагностика</button>}
          <button className={activeTab === 'answers' ? 'active' : ''} onClick={() => setActiveTab('answers')}><FileText size={16}/>Відповіді <span>{answerEntries.length}</span></button>
          <button className={activeTab === 'history' ? 'active' : ''} onClick={() => setActiveTab('history')}><History size={16}/>Історія</button>
        </div>
        <div className="crm-detail-body crm-detail-body-modern">
          <div className="crm-motion-tab-panel" key={activeTab}>
          {activeTab === 'overview' && <>
            <div className="crm-detail-summary-grid">
              <div className="crm-detail-card crm-contact-detail-card"><div className="crm-detail-card-heading"><Mail size={17}/><span>Email</span></div><strong>{email || (lead.contactMethod === 'email' ? lead.contactValue : 'Не вказано')}</strong>{email && <CopyValue value={email} label="Копіювати email"/>}</div>
              <div className="crm-detail-card crm-contact-detail-card"><div className="crm-detail-card-heading"><Phone size={17}/><span>Телефон</span></div><strong>{phone || (lead.contactMethod === 'phone' ? lead.contactValue : 'Не вказано')}</strong>{phone && <CopyValue value={phone} label="Копіювати номер"/>}</div>
              <div className="crm-detail-card"><div className="crm-detail-card-heading"><CalendarDays size={17}/><span>Дата заявки</span></div><strong>{formatDate(lead.createdAt)}</strong><small>{formatDateTime(lead.createdAt)}</small></div>
              <div className="crm-detail-card"><div className="crm-detail-card-heading"><Database size={17}/><span>Джерело</span></div><strong>{lead.sourceLabel}</strong><small>{lead.sourceValue || '—'}</small></div>
            </div>
            <div className="crm-detail-meta-row"><span><strong>Мова:</strong> {lead.locale === 'en' ? 'English' : lead.locale === 'ua' ? 'Українська' : '—'}</span><span><strong>Referrer:</strong> {lead.referrer || 'Не збережено'}</span></div>
            <section className="crm-detail-section crm-status-editor crm-status-editor-modern"><div><div className="crm-detail-section-title"><Activity size={17}/><h3>Статус роботи з клієнтом</h3></div><p>Зміна одразу зберігається в оригінальній таблиці Supabase.</p></div><select value={lead.status} disabled={busy} onChange={(event) => onStatusChange(lead, event.target.value)}>{options.map((status) => <option key={status} value={status}>{getStatusLabel(status)}</option>)}</select></section>
            <FollowUpPanel lead={lead} now={now} busy={busy} onAction={onFollowUp}/>
            <section className="crm-detail-section crm-summary-section"><div className="crm-detail-section-title"><Sparkles size={17}/><h3>{isProspect ? 'Нотатки та наступні дії' : 'Короткий висновок AI'}</h3></div>{isProspect ? <p className="crm-detail-summary-text">{lead.notes || research.next_step || 'Відкрий вкладку «Досьє та скрипт» для деталей контакту.'}</p> : diagnosis.summary ? <p className="crm-detail-summary-text">{diagnosis.summary}</p> : <p className="crm-muted-note">AI-висновок для цієї заявки не збережений.</p>}</section>
            {answerEntries.length > 0 && <section className="crm-detail-section crm-form-section"><div className="crm-detail-section-title"><FileText size={17}/><h3>Дані з форми клієнта</h3><button type="button" className="crm-form-show-all" onClick={() => setActiveTab('answers')}>Усі {answerEntries.length} відповіді <ArrowRight size={15}/></button></div><FormAnswers entries={answerEntries.slice(0, 6)} compact /></section>}
          </>}
          {activeTab === 'diagnosis' && <section className="crm-detail-section crm-detail-section-first"><div className="crm-detail-section-title"><Sparkles size={17}/><h3>AI-діагностика</h3></div>
            {diagnosis.summary || diagnosis.bottleneck || diagnosis.next_step ? <div className="crm-diagnosis-content crm-diagnosis-content-modern">
              {diagnosis.summary && <div className="crm-diagnosis-primary"><label>Короткий висновок</label><p>{diagnosis.summary}</p></div>}
              {diagnosis.bottleneck && <div><label>Основна перешкода</label><p>{diagnosis.bottleneck}</p></div>}
              {diagnosis.next_step && <div><label>Рекомендований наступний крок</label><p>{diagnosis.next_step}</p></div>}
              {diagnosis.recommended_approach && <div className="crm-diagnosis-wide"><label>Рекомендований підхід</label><p>{diagnosis.recommended_approach}</p></div>}
              {diagnosis.value_hypothesis && <div><label>Очікувана цінність</label><p>{diagnosis.value_hypothesis}</p></div>}
              {Array.isArray(diagnosis.workflow_steps) && diagnosis.workflow_steps.length > 0 && <div className="crm-diagnosis-wide"><label>Кроки робочого процесу</label><ol>{diagnosis.workflow_steps.map((step, index) => <li key={index}>{step}</li>)}</ol></div>}
            </div> : <p className="crm-muted-note">Для цього джерела AI-діагностика не збережена.</p>}
          </section>}
          {activeTab === 'research' && isProspect && <section className="crm-detail-section crm-detail-section-first crm-research-section"><div className="crm-detail-section-title"><FileText size={19}/><h3>Інформація про потенційного клієнта</h3></div><div className="crm-research-grid">{[['Місто',lead.city],['Ніша',lead.industry],['Сайт',lead.website],['Пріоритет',lead.priority],['Нотатки',lead.notes],['Публічний факт',research.public_fact],['Гіпотеза (не підтверджено)',research.hypothesis],['Пілот',research.pilot],['Запитання для перевірки',research.validation_question],['Канал зв’язку',research.recommended_channel],['Джерело контакту',research.contact_source],['Привід звернення',research.outreach_reason],['Наступний крок',research.next_step],['Відповідь клієнта',research.client_reply],['Дата перевірки',research.checked_at]].filter(([,v])=>Boolean(v)).map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>{research.outreach_message && <div className="crm-outreach-script"><div><strong>Готове повідомлення</strong><CopyValue value={research.outreach_message} label="Копіювати текст"/></div><p>{research.outreach_message}</p></div>}</section>}
          {activeTab === 'answers' && <section className="crm-detail-section crm-detail-section-first"><div className="crm-detail-section-title"><FileText size={17}/><h3>Відповіді клієнта</h3></div><FormAnswers entries={answerEntries} />
            {(lead.website || lead.mainProblem || lead.operationVolume || lead.industry) && <div className="crm-answer-grid crm-answer-grid-modern crm-answer-extra">{lead.website && <div><span>Сайт</span><strong>{lead.website}</strong></div>}{lead.industry && <div><span>Галузь</span><strong>{lead.industry}</strong></div>}{lead.mainProblem && <div><span>Основна проблема</span><strong>{lead.mainProblem}</strong></div>}{lead.operationVolume && <div><span>Обсяг операцій</span><strong>{lead.operationVolume}</strong></div>}</div>}
          </section>}
          {activeTab === 'history' && <section className="crm-detail-section crm-detail-section-first"><div className="crm-detail-section-title"><History size={17}/><h3>Історія заявки</h3></div><div className="crm-history-list"><div><i/><span><strong>Заявку створено</strong><small>{formatDateTime(lead.createdAt)}</small></span></div>{lead.updatedAt && <div><i/><span><strong>Останнє оновлення запису</strong><small>{formatDateTime(lead.updatedAt)}</small></span></div>}{lead.consentAt && <div><i/><span><strong>Згода на контакт</strong><small>{formatDateTime(lead.consentAt)}</small></span></div>}</div><p className="crm-history-note">Поточна таблиця зберігає дату створення та останнього оновлення, але не окремий журнал кожної зміни статусу.</p></section>}
          </div>
        </div>
        <footer className="crm-detail-footer"><span>Джерело даних: <code>{lead.sourceTable}</code></span><button className="crm-secondary-button" onClick={onClose}>Закрити картку</button></footer>
      </section>
    </div>
  );
}

function LeadTable({ items, onOpen, onStatusChange, busyId, now }) {
  if (!items.length) return <div className="crm-empty-state"><div><Users size={25} /></div><strong>Заявок не знайдено</strong><p>Змініть фільтри або оновіть дані з Supabase.</p></div>;
  return (
    <>
      <div className="crm-table-scroll crm-desktop-lead-table">
        <table className="crm-leads-table">
          <thead><tr><th>Клієнт</th><th>Контакт</th><th>Джерело</th><th>Пріоритет</th><th>Статус</th><th>Дата</th><th /></tr></thead>
          <tbody>{items.map((lead, index) => {
            const options = statusOptionsFor(lead);
            return <tr key={`${lead.sourceTable}-${lead.id}`} onClick={() => onOpen(lead)} className={`${lead.status === 'new' ? 'crm-lead-row-new' : ''} ${followUpDue(lead,now) ? 'crm-follow-up-row' : ''}`}>
              <td><div className="crm-client-cell"><span className={`crm-avatar crm-avatar-${index % 5}`}>{initials(lead.name)}</span><div><strong>{lead.name}</strong><small>{lead.company || lead.industry || lead.sourceValue || 'Компанія не вказана'}</small>{lead.sourceTable === 'leads' && companyDirection(lead) !== 'Без типу компанії' && <span className="crm-company-industry-pill" title={companyDirection(lead)}>{companyDirection(lead)}</span>}</div></div></td>
              <td><div className="crm-contact-cell">{lead.contactMethod === 'phone' ? <Phone size={13} /> : <Mail size={13} />}<span>{lead.email || lead.contactValue || '—'}{lead.phone && lead.email ? <small className="crm-second-contact">{lead.phone}</small> : null}</span></div></td>
              <td><SourcePill lead={lead} /></td>
              <td><QualificationPill value={lead.qualification} priority={lead.priority} /></td>
              <td onClick={(event) => event.stopPropagation()}><select className={`crm-status-select crm-select-${getStatusTone(lead.status)}`} aria-label={`Статус ${lead.name}`} value={lead.status} disabled={busyId === `${lead.sourceTable}:${lead.id}`} onChange={(event) => onStatusChange(lead, event.target.value)}>{options.map((status) => <option key={status} value={status}>{getStatusLabel(status)}</option>)}</select></td>
              <td><span className="crm-date-cell">{formatDate(lead.createdAt)}</span><FollowUpBadge lead={lead} now={now}/></td>
              <td><button className="crm-row-open" aria-label="Відкрити картку"><ChevronRight size={17} /></button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <div className="crm-mobile-lead-list">
        {items.map((lead, index) => {
          const options = statusOptionsFor(lead);
          const busy = busyId === `${lead.sourceTable}:${lead.id}`;
          return (
            <article className={`crm-mobile-lead-card ${lead.status === 'new' ? 'crm-mobile-lead-new' : ''} ${followUpDue(lead,now)?'crm-follow-up-mobile':''}`} key={`mobile-${lead.sourceTable}-${lead.id}`}>
              <button className="crm-mobile-lead-main" onClick={() => onOpen(lead)}>
                <span className={`crm-avatar crm-avatar-${index % 5}`}>{initials(lead.name)}</span>
                <span className="crm-mobile-lead-identity"><strong>{lead.name}</strong><small>{lead.company || lead.industry || 'Компанія не вказана'}</small>{lead.sourceTable === 'leads' && companyDirection(lead) !== 'Без типу компанії' && <span className="crm-company-industry-pill" title={companyDirection(lead)}>{companyDirection(lead)}</span>}</span>
                <ChevronRight size={17} />
              </button>
              <div className="crm-mobile-lead-meta">
                <span className="crm-mobile-contact">{lead.contactMethod === 'phone' ? <Phone size={13} /> : <Mail size={13} />}{lead.contactValue || 'Контакт не вказано'}</span>
                <span className="crm-mobile-date">{formatDate(lead.createdAt)}</span><FollowUpBadge lead={lead} now={now}/>
              </div>
              <div className="crm-mobile-lead-footer">
                <div className="crm-mobile-lead-tags"><QualificationPill value={lead.qualification} priority={lead.priority} /><SourcePill lead={lead} /></div>
                <select className={`crm-status-select crm-select-${getStatusTone(lead.status)}`} aria-label={`Статус ${lead.name}`} value={lead.status} disabled={busy} onClick={(event) => event.stopPropagation()} onChange={(event) => onStatusChange(lead, event.target.value)}>{options.map((status) => <option key={status} value={status}>{getStatusLabel(status)}</option>)}</select>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

function ClientTable({ clients, onOpen }) {
  if (!clients.length) return <div className="crm-empty-state"><Users size={26} /><strong>У public.clients немає записів</strong><p>Це реальна порожня відповідь із бази, не демонстраційні дані.</p></div>;
  return <div className="crm-client-table-wrap"><table className="crm-client-table crm-client-table-compact"><thead><tr><th>КЛІЄНТ</th><th>EMAIL</th><th>ТЕЛЕФОН</th><th>РЕЄСТРАЦІЯ</th><th>СТАТУС</th></tr></thead><tbody>
    {clients.map((client, index) => {
      const status = brokerClientStatus(client);
      return <tr key={String(client.chat_id)} onClick={() => onOpen(client)} className={`crm-client-row ${client.never_opened ? 'crm-client-row-never-opened' : ''}`}>
        <td><div className="crm-client-identity"><span className={`crm-avatar crm-avatar-${index % 5}`}>{initials(clientName(client))}</span><span><strong>{clientName(client)}</strong><small>{client.username ? `@${client.username}` : `ID ${client.chat_id}`}</small></span></div></td>
        <td><span className="crm-contact-value">{client.email || '—'}</span></td>
        <td><span className="crm-contact-value">{client.phone || 'Не вказано'}</span></td>
        <td><strong className="crm-table-date">{formatDate(client.created_at)}</strong></td>
        <td><span className={`crm-client-status crm-client-status-${status.tone}`}><i/>{status.label}</span></td>
      </tr>;
    })}
  </tbody></table></div>;
}

function ClientDetails({ client, onClose }) {
  const [activeTab, setActiveTab] = useState('overview');
  useEffect(() => { setActiveTab('overview'); }, [client?.chat_id]);
  if (!client) return null;
  const access = clientAccess(client);
  const status = brokerClientStatus(client);
  return <div className="crm-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="crm-client-modal crm-client-modal-modern" role="dialog" aria-modal="true" aria-label="Картка клієнта BrokerAudit">
      <header className="crm-detail-header crm-detail-header-modern"><div className="crm-detail-identity"><span className="crm-avatar crm-avatar-large">{initials(clientName(client))}</span><div><div className="crm-detail-eyebrow">BROKERAUDIT · КАРТКА КЛІЄНТА</div><h2>{clientName(client)}</h2><p>{client.username ? `@${client.username}` : `Chat ID ${client.chat_id}`}</p></div></div><div className="crm-detail-header-actions"><span className={`crm-client-status crm-client-status-${status.tone}`}><i/>{status.label}</span><button className="crm-icon-button" onClick={onClose} aria-label="Закрити"><X size={19} /></button></div></header>
      <div className="crm-detail-tabs" role="tablist" aria-label="Розділи картки клієнта"><button className={activeTab==='overview'?'active':''} onClick={()=>setActiveTab('overview')}><UserRound size={16}/>Огляд</button><button className={activeTab==='access'?'active':''} onClick={()=>setActiveTab('access')}><ShieldCheck size={16}/>Доступ</button><button className={activeTab==='activity'?'active':''} onClick={()=>setActiveTab('activity')}><History size={16}/>Активність</button></div>
      <div className="crm-client-modal-body crm-detail-body-modern">
        <div className="crm-motion-tab-panel" key={activeTab}>
        {activeTab==='overview' && <>
          <div className="crm-detail-summary-grid">
            <div className="crm-detail-card crm-contact-detail-card"><div className="crm-detail-card-heading"><Mail size={17}/><span>Email</span></div><strong>{client.email || 'Не вказано'}</strong>{client.email && <CopyValue value={client.email} label="Копіювати email"/>}</div>
            <div className="crm-detail-card crm-contact-detail-card"><div className="crm-detail-card-heading"><Phone size={17}/><span>Телефон</span></div><strong>{client.phone || 'Не вказано'}</strong>{client.phone && <CopyValue value={client.phone} label="Копіювати номер"/>}</div>
            <div className="crm-detail-card"><div className="crm-detail-card-heading"><CalendarDays size={17}/><span>Реєстрація</span></div><strong>{formatDate(client.created_at)}</strong><small>{formatDateTime(client.created_at)}</small></div>
            <div className="crm-detail-card"><div className="crm-detail-card-heading"><UserRound size={17}/><span>Telegram</span></div><strong>{client.username ? `@${client.username}` : 'Не вказано'}</strong><small>Chat ID: {client.chat_id || '—'}</small></div>
          </div>
          {client.never_opened && <div className="crm-first-login-alert"><span className="crm-first-login-pulse"/><div><strong>Клієнт ще жодного разу не входив</strong><small>Після першого входу в BrokerAudit цей індикатор зникне автоматично.</small></div></div>}
        </>}
        {activeTab==='access' && <>
          <div className="crm-client-access-grid"><div><span>Тариф</span><strong>{clientPlan(client)}</strong></div><div><span>Статус доступу</span><strong className={`crm-access-text-${access.tone}`}>{access.label}</strong></div><div><span>Підписка до</span><strong>{formatDateTime(client.sub_ends_at)}</strong></div><div><span>Trial до</span><strong>{formatDateTime(client.trial_ends_at)}</strong></div><div><span>Стан акаунта</span><strong>{client.bot_state || 'normal'}</strong></div><div><span>Вебакаунт</span><strong>{client.auth_user_found ? 'Підтверджено' : client.site_user_id ? 'Не знайдено' : 'Не прив’язано'}</strong></div></div>
          <p className="crm-history-note">Ця картка працює в режимі перегляду. Зміни тарифу, підписки, лімітів і балансу виконуються у BrokerAudit, не в Client Workspace.</p>
        </>}
        {activeTab==='activity' && <>
          <div className="crm-history-list"><div><i/><span><strong>Реєстрація клієнта</strong><small>{formatDateTime(client.created_at)}</small></span></div><div><i className={client.last_sign_in_at?'':'is-pending'}/><span><strong>{client.last_sign_in_at?'Останній вхід':'Перший вхід ще не відбувся'}</strong><small>{client.last_sign_in_at ? formatDateTime(client.last_sign_in_at) : 'Supabase Auth не має last_sign_in_at для цього користувача'}</small></span></div></div>
          <div className="crm-detail-meta-row"><span><strong>Supabase Auth:</strong> {client.auth_user_found ? 'користувача знайдено' : 'немає підтвердженого зв’язку'}</span><span><strong>site_user_id:</strong> {client.site_user_id || 'не задано'}</span></div>
        </>}
        </div>
      </div>
      <footer className="crm-detail-footer"><span>Джерело: <code>public.clients</code> + Supabase Auth</span><button className="crm-secondary-button" onClick={onClose}>Закрити картку</button></footer>
    </section>
  </div>;
}

function ActivityChart({ clients, items, range, onRangeChange }) {
  const buckets = useMemo(() => {
    const now = new Date();
    const count = 6;
    const step = range / count;
    return Array.from({ length: count }, (_, index) => {
      const start = new Date(now.getTime() - (range - index * step) * 86400000);
      const end = new Date(now.getTime() - (range - (index + 1) * step) * 86400000);
      const inRange = (value) => { if (!value) return false; const date = new Date(value); return date >= start && date < end; };
      return {
        label: new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' }).format(start),
        clients: clients.filter((client) => inRange(client.created_at)).length,
        leads: items.filter((lead) => inRange(lead.createdAt)).length,
      };
    });
  }, [clients, items, range]);
  const max = Math.max(1, ...buckets.flatMap((bucket) => [bucket.clients, bucket.leads]));
  const chartWidth = 680, chartHeight = 230, left = 36, right = 14, top = 14, bottom = 30;
  const plotWidth = chartWidth - left - right, plotHeight = chartHeight - top - bottom;
  const pointsFor = (key) => buckets.map((bucket, index) => ({
    x: left + (buckets.length <= 1 ? 0 : index * plotWidth / (buckets.length - 1)),
    y: top + plotHeight - (bucket[key] / max) * plotHeight,
    value: bucket[key],
  }));
  const clientPoints = pointsFor('clients');
  const leadPoints = pointsFor('leads');
  const linePath = (points) => points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const areaPath = (points) => `${linePath(points)} L ${points[points.length - 1].x} ${top + plotHeight} L ${points[0].x} ${top + plotHeight} Z`;
  return <section className="crm-glass-panel crm-activity-panel crm-chart-card-modern">
    <div className="crm-panel-heading"><div><h2>Реєстрації та заявки</h2><p>Динаміка фактичних записів із Supabase</p></div><div className="crm-range-switch">{[30, 90, 180].map((days) => <button key={days} className={range === days ? 'active' : ''} onClick={() => onRangeChange(days)}>{days} дн.</button>)}</div></div>
    <div className="crm-chart-legend"><span><i className="legend-clients"/>Реєстрації BrokerAudit</span><span><i className="legend-leads"/>Заявки SyncAI</span></div>
    <div className="crm-line-chart-wrap"><svg className="crm-line-chart" viewBox={`0 0 ${chartWidth} ${chartHeight}`} role="img" aria-label="Графік реєстрацій і заявок за обраний період">
      <defs><linearGradient id="clientAreaFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#19b9ff" stopOpacity=".32"/><stop offset="100%" stopColor="#19b9ff" stopOpacity="0"/></linearGradient><linearGradient id="leadAreaFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#16e6a0" stopOpacity=".24"/><stop offset="100%" stopColor="#16e6a0" stopOpacity="0"/></linearGradient></defs>
      {[0,1,2,3].map((line) => { const y = top + plotHeight * line / 3; return <g key={line}><line x1={left} x2={chartWidth-right} y1={y} y2={y} className="crm-chart-gridline"/><text x="5" y={y+4} className="crm-chart-axis-label">{Math.round(max * (3-line) / 3)}</text></g>; })}
      <path d={areaPath(clientPoints)} fill="url(#clientAreaFill)"/><path d={areaPath(leadPoints)} fill="url(#leadAreaFill)"/>
      <path d={linePath(clientPoints)} className="crm-chart-line crm-chart-line-clients"/><path d={linePath(leadPoints)} className="crm-chart-line crm-chart-line-leads"/>
      {clientPoints.map((point,index)=><circle key={`c-${index}`} cx={point.x} cy={point.y} r="4.5" className="crm-chart-dot crm-chart-dot-clients"><title>{buckets[index].label}: {point.value} реєстрацій</title></circle>)}
      {leadPoints.map((point,index)=><circle key={`l-${index}`} cx={point.x} cy={point.y} r="4.5" className="crm-chart-dot crm-chart-dot-leads"><title>{buckets[index].label}: {point.value} заявок</title></circle>)}
      {buckets.map((bucket,index)=><text key={bucket.label} x={left + index * plotWidth / (buckets.length-1)} y={chartHeight-7} textAnchor="middle" className="crm-chart-axis-label">{bucket.label}</text>)}
    </svg></div>
    <div className="crm-chart-footnote">Графік не додає демодані: відображаються лише записи з датами створення.</div>
  </section>;
}

function SourceDonut({ items }) {
  const data = [
    { label: 'AI-діагностика', count: items.filter((item) => item.sourceTable === 'syncai_ai_diagnostic_leads').length, color: '#12b9ff' },
    { label: 'Автоматизація', count: items.filter((item) => item.sourceTable === 'automation_leads').length, color: '#13dfa0' },
    { label: 'Ручні ліди', count: items.filter((item) => item.sourceTable === 'leads').length, color: '#9c7bff' },
  ];
  const total = data.reduce((sum, item) => sum + item.count, 0);
  let cursor = 0;
  const stops = data.map((item) => { const start = cursor; cursor += total ? item.count / total * 100 : 0; return `${item.color} ${start}% ${cursor}%`; });
  const background = total ? `conic-gradient(${stops.join(',')})` : 'conic-gradient(rgba(123,166,194,.22) 0 100%)';
  return <section className="crm-glass-panel crm-mini-analytics-card crm-source-donut-card"><div className="crm-panel-heading"><div><h2>Джерела заявок</h2><p>Канали надходження SyncAI</p></div><span className="crm-panel-icon"><PieChart size={18}/></span></div><div className="crm-donut-layout"><div className="crm-donut" style={{background}}><div><strong>{total}</strong><small>заявок</small></div></div><div className="crm-donut-legend">{data.map((item)=> <div key={item.label}><i style={{background:item.color}}/><span>{item.label}</span><strong>{item.count}</strong></div>)}</div></div></section>;
}

function ClientStatusChart({ clients }) {
  const data = [
    { label: 'Активні', count: clients.filter((client) => clientAccess(client).label === 'Активний').length, tone: 'active' },
    { label: 'Нові', count: clients.filter((client) => client.never_opened).length, tone: 'new' },
    { label: 'Завершені', count: clients.filter((client) => clientAccess(client).label === 'Завершився').length, tone: 'expired' },
    { label: 'Обмежені', count: clients.filter((client) => clientAccess(client).label === 'Обмежений').length, tone: 'limited' },
  ];
  const max = Math.max(1, ...data.map((item) => item.count));
  return <section className="crm-glass-panel crm-mini-analytics-card crm-client-status-chart-card"><div className="crm-panel-heading"><div><h2>Статуси клієнтів</h2><p>Фактичний стан доступу BrokerAudit</p></div><span className="crm-panel-icon"><BarChart3 size={18}/></span></div><div className="crm-status-bars">{data.map((item)=> <div className="crm-status-bar-item" key={item.label}><strong>{item.count}</strong><div className="crm-status-bar-track"><i className={`tone-${item.tone}`} style={{height:`${Math.max(item.count ? 8 : 3, item.count/max*100)}%`}}/></div><small>{item.label}</small></div>)}</div></section>;
}

function KeyInsights({ clients, items }) {
  const neverOpened = clients.filter((client) => client.never_opened).length;
  const newLeads = items.filter((item) => item.status === 'new').length;
  const active = clients.filter((client) => clientAccess(client).label === 'Активний').length;
  return <section className="crm-glass-panel crm-mini-analytics-card crm-insights-card"><div className="crm-panel-heading"><div><h2>Ключові показники</h2><p>Потребують уваги</p></div><span className="crm-panel-icon"><Zap size={18}/></span></div><div className="crm-insight-stat"><span className="crm-insight-icon insight-green"><Users size={18}/></span><div><strong>{neverOpened}</strong><small>Ще не входили</small></div></div><div className="crm-insight-stat"><span className="crm-insight-icon insight-cyan"><Sparkles size={18}/></span><div><strong>{newLeads}</strong><small>Нові заявки SyncAI</small></div></div><div className="crm-insight-stat"><span className="crm-insight-icon insight-blue"><ShieldCheck size={18}/></span><div><strong>{active}</strong><small>Активний доступ</small></div></div></section>;
}

function ProductBreakdown({ clients, items, onNavigate }) {
  const neverOpened = clients.filter((client) => client.never_opened).length;
  const linked = clients.filter((client) => client.auth_user_found).length;
  const noWebAccount = clients.filter((client) => !client.site_user_id).length;
  const sources = [
    { name: 'AI-діагностика', count: items.filter((item) => item.sourceTable === 'syncai_ai_diagnostic_leads').length, action: 'syncai' },
    { name: 'Автоматизація', count: items.filter((item) => item.sourceTable === 'automation_leads').length, action: 'automation' },
    { name: 'Ручні ліди', count: items.filter((item) => item.sourceTable === 'leads').length, action: 'manual' },
  ];
  return <section className="crm-glass-panel crm-breakdown-panel"><div className="crm-panel-heading"><div><h2>Активність клієнтів</h2><p>Перший вхід та прив’язка вебакаунта</p></div><span className="crm-panel-icon"><Activity size={18} /></span></div>
    <div className="crm-breakdown-block">
      <div className="crm-breakdown-row"><div><span>Ще не заходили</span><strong>{neverOpened}</strong></div><span className="crm-breakdown-track"><i className="tone-amber" style={{ width: `${clients.length ? (neverOpened / clients.length) * 100 : 0}%` }} /></span></div>
      <div className="crm-breakdown-row"><div><span>Вебакаунт підтверджений</span><strong>{linked}</strong></div><span className="crm-breakdown-track"><i className="tone-teal" style={{ width: `${clients.length ? (linked / clients.length) * 100 : 0}%` }} /></span></div>
      <div className="crm-breakdown-row"><div><span>Без вебакаунта</span><strong>{noWebAccount}</strong></div><span className="crm-breakdown-track"><i className="tone-blue" style={{ width: `${clients.length ? (noWebAccount / clients.length) * 100 : 0}%` }} /></span></div>
    </div>
    <div className="crm-breakdown-divider" />
    <div className="crm-breakdown-block"><div className="crm-breakdown-title"><strong>Контакти та заявки SyncAI</strong><small>{items.length} записів</small></div>{sources.map((source) => <button className="crm-breakdown-source" key={source.name} onClick={() => onNavigate(source.action)}><span>{source.name}</span><strong>{source.count}</strong><ArrowUpRight size={15} /></button>)}</div>
  </section>;
}

function Dashboard({ items, clients, onOpenAll, onOpenClients, onOpenLead, onOpenClient, onNavigate, range, onRangeChange }) {
  const activeClients = clients.filter((client) => clientAccess(client).label === 'Активний').length;
  const diagnostics = items.filter((lead) => lead.sourceTable === 'syncai_ai_diagnostic_leads');
  const automations = items.filter((lead) => lead.sourceTable === 'automation_leads');
  const recentClients = [...clients].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)).slice(0, 5);
  const recentLeads = [...items].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 5);
  const attentionClients = clients.filter((client) => {
    const expiry = client.sub_ends_at || client.trial_ends_at;
    return expiry && new Date(expiry).getTime() > Date.now() && new Date(expiry).getTime() < Date.now() + 14 * 86400000;
  }).slice(0, 3);
  return <>
    <div className="crm-page-heading crm-workspace-heading"><div><span className="crm-eyebrow">CLIENT OPERATIONS · OVERVIEW</span><h1>Операційна панель</h1><p>Окремий контроль клієнтів BrokerAudit та заявок SyncAI в одному робочому просторі.</p></div><button className="crm-secondary-button" onClick={() => onNavigate('analytics')}><BarChart3 size={17} /> Відкрити аналітику</button></div>
    <div className="crm-kpi-grid crm-kpi-grid-reference">
      <button className="crm-kpi-card crm-kpi-clickable" onClick={onOpenClients}><div className="crm-kpi-top"><GlassIcon tone="blue"><Building2 size={22} /></GlassIcon><span className="crm-kpi-caption">BROKERAUDIT</span><KpiSparkline tone="blue"/></div><div className="crm-kpi-number">{formatNumber(clients.length)}</div><div className="crm-kpi-label">Клієнти продукту</div><div className="crm-kpi-foot"><span>{activeClients} з чинним доступом</span><span className="crm-kpi-foot-icon"><ArrowUpRight size={17} /></span></div></button>
      <button className="crm-kpi-card crm-kpi-clickable" onClick={onOpenClients}><div className="crm-kpi-top"><GlassIcon tone="teal"><CheckCircle2 size={22} /></GlassIcon><span className="crm-kpi-caption">ДОСТУП</span><KpiSparkline tone="green"/></div><div className="crm-kpi-number">{formatNumber(activeClients)}</div><div className="crm-kpi-label">Активні підписки / trial</div><div className="crm-kpi-foot"><span>За датою завершення доступу</span><span className="crm-kpi-foot-icon"><ShieldCheck size={17} /></span></div></button>
      <button className="crm-kpi-card crm-kpi-clickable" onClick={() => onNavigate('syncai')}><div className="crm-kpi-top"><GlassIcon tone="violet"><Sparkles size={22} /></GlassIcon><span className="crm-kpi-caption">SYNCAI</span><KpiSparkline tone="cyan"/></div><div className="crm-kpi-number">{formatNumber(diagnostics.length)}</div><div className="crm-kpi-label">AI-діагностика</div><div className="crm-kpi-foot"><span>{diagnostics.filter((lead) => lead.status === 'new').length} нових звернень</span><span className="crm-kpi-foot-icon"><ArrowUpRight size={17} /></span></div></button>
      <button className="crm-kpi-card crm-kpi-clickable" onClick={() => onNavigate('automation')}><div className="crm-kpi-top"><GlassIcon tone="amber"><Workflow size={22} /></GlassIcon><span className="crm-kpi-caption">SYNCAI</span><KpiSparkline tone="amber"/></div><div className="crm-kpi-number">{formatNumber(automations.length)}</div><div className="crm-kpi-label">Запити на автоматизацію</div><div className="crm-kpi-foot"><span>{automations.filter((lead) => lead.status === 'new').length} очікують обробки</span><span className="crm-kpi-foot-icon"><ArrowUpRight size={17} /></span></div></button>
    </div>
    <div className="crm-reference-grid">
      <section className="crm-glass-panel crm-reference-table-panel"><div className="crm-panel-heading"><div><h2>Клієнти BrokerAudit</h2><p>Останні реєстрації · контакти та перший вхід</p></div><button className="crm-text-button" onClick={onOpenClients}>Усі клієнти <ArrowRight size={16} /></button></div>
        {recentClients.length ? <div className="crm-overview-table-wrap"><table className="crm-overview-table"><thead><tr><th>КЛІЄНТ</th><th>EMAIL</th><th>ТЕЛЕФОН</th><th>РЕЄСТРАЦІЯ</th><th>СТАТУС</th></tr></thead><tbody>{recentClients.map((client, index) => { const status = brokerClientStatus(client); return <tr key={String(client.chat_id)} onClick={() => onOpenClient(client)} className={`crm-client-row ${client.never_opened ? 'crm-client-row-never-opened' : ''}`}><td><div className="crm-client-identity"><span className={`crm-avatar crm-avatar-${index % 5}`}>{initials(clientName(client))}</span><span><strong>{clientName(client)}</strong><small>{client.username ? `@${client.username}` : `ID ${client.chat_id}`}</small></span></div></td><td><span className="crm-contact-value">{client.email || '—'}</span></td><td><span className="crm-contact-value">{client.phone || 'Не вказано'}</span></td><td><strong className="crm-table-date">{formatDate(client.created_at)}</strong></td><td><span className={`crm-client-status crm-client-status-${status.tone}`}><i/>{status.label}</span></td></tr>; })}</tbody></table></div> : <div className="crm-empty-inline">У public.clients поки немає клієнтів.</div>}
      </section>
      <aside className="crm-reference-rail">
        <section className="crm-glass-panel crm-syncai-card"><div className="crm-panel-heading"><div><h2>SyncAI · Останні заявки</h2><p>Діагностика, автоматизація і контакти</p></div><GlassIcon tone="violet"><Sparkles size={18} /></GlassIcon></div>
          {recentLeads.length ? <div className="crm-syncai-list">{recentLeads.map((lead) => <button className={`crm-syncai-row ${lead.status === 'new' ? 'crm-syncai-row-new' : ''}`} key={`${lead.sourceTable}-${lead.id}`} onClick={() => onOpenLead(lead)}><span className={`crm-syncai-mark ${lead.sourceTable === 'automation_leads' ? 'is-automation' : ''}`}>{lead.sourceTable === 'automation_leads' ? <Workflow size={17} /> : <Sparkles size={17} />}</span><span className="crm-syncai-main"><strong>{lead.name}</strong><small>{lead.sourceLabel} · {formatDate(lead.createdAt)}</small></span><StatusPill status={lead.status} /></button>)}</div> : <div className="crm-rail-empty"><Sparkles size={22} /><strong>Нових заявок поки немає</strong><span>Коли SyncAI отримає звернення, вони з’являться тут.</span></div>}
          <button className="crm-card-link" onClick={() => onNavigate('syncai')}>Перейти до SyncAI <ArrowRight size={15} /></button>
        </section>
        <section className="crm-glass-panel crm-attention-card"><div className="crm-panel-heading"><div><h2>Потрібна увага</h2><p>Найближчі зміни доступу</p></div><GlassIcon tone="amber"><AlertTriangle size={18} /></GlassIcon></div>
          {attentionClients.length ? <div className="crm-attention-list">{attentionClients.map((client) => <button key={String(client.chat_id)} onClick={() => onOpenClient(client)}><span><strong>{clientName(client)}</strong><small>Доступ до {formatDate(client.sub_ends_at || client.trial_ends_at)}</small></span><ArrowUpRight size={15} /></button>)}</div> : <div className="crm-attention-empty"><CheckCircle2 size={18} /><span>Немає доступів, що завершуються протягом 14 днів.</span></div>}
        </section>
      </aside>
    </div>
    <div className="crm-analytics-row crm-dashboard-analytics"><ActivityChart clients={clients} items={items} range={range} onRangeChange={onRangeChange} /><SourceDonut items={items}/><ClientStatusChart clients={clients}/><KeyInsights clients={clients} items={items}/></div>
  </>;
}

function AnalyticsPage({ clients, items, range, onRangeChange, onNavigate }) {
  const planCounts = Object.entries(clients.reduce((acc, client) => { const key = clientPlan(client); acc[key] = (acc[key] || 0) + 1; return acc; }, {})).sort((a, b) => b[1] - a[1]);
  const expiring = clients.filter((client) => { const expiry = client.sub_ends_at || client.trial_ends_at; return expiry && new Date(expiry).getTime() < Date.now() + 30 * 86400000 && new Date(expiry).getTime() >= Date.now(); }).length;
  const neverOpened = clients.filter((client) => client.never_opened).length;
  const withWebAccount = clients.filter((client) => client.auth_user_found).length;
  return <>
    <div className="crm-page-heading"><div><span className="crm-eyebrow">ANALYTICS · PRODUCT HEALTH</span><h1>Аналітика</h1><p>Реєстрації, перші входи, підписки BrokerAudit та воронка SyncAI.</p></div></div>
    <div className="crm-kpi-grid crm-kpi-grid-reference crm-analytics-kpis">
      <article className="crm-kpi-card"><div className="crm-kpi-top"><GlassIcon tone="blue"><Users size={22} /></GlassIcon><span className="crm-kpi-caption">BROKERAUDIT</span></div><div className="crm-kpi-number">{formatNumber(clients.length)}</div><div className="crm-kpi-label">Усього клієнтів</div></article>
      <article className="crm-kpi-card"><div className="crm-kpi-top"><GlassIcon tone="amber"><Clock3 size={22} /></GlassIcon><span className="crm-kpi-caption">ПЕРШИЙ ВХІД</span></div><div className="crm-kpi-number">{formatNumber(neverOpened)}</div><div className="crm-kpi-label">Ще не заходили</div></article>
      <article className="crm-kpi-card"><div className="crm-kpi-top"><GlassIcon tone="teal"><CheckCircle2 size={22} /></GlassIcon><span className="crm-kpi-caption">ДОСТУП</span></div><div className="crm-kpi-number">{formatNumber(clients.filter((client) => clientAccess(client).label === 'Активний').length)}</div><div className="crm-kpi-label">Чинний доступ</div></article>
      <article className="crm-kpi-card"><div className="crm-kpi-top"><GlassIcon tone="violet"><Sparkles size={22} /></GlassIcon><span className="crm-kpi-caption">SYNCAI</span></div><div className="crm-kpi-number">{formatNumber(items.length)}</div><div className="crm-kpi-label">Заявки та контакти</div></article>
    </div>
    <div className="crm-analytics-row crm-analytics-page-row"><ActivityChart clients={clients} items={items} range={range} onRangeChange={onRangeChange} /><section className="crm-glass-panel crm-breakdown-panel"><div className="crm-panel-heading"><div><h2>Розподіл тарифів</h2><p>Клієнти за plan_status</p></div><span className="crm-panel-icon"><PieChart size={18} /></span></div><div className="crm-plan-breakdown">{planCounts.length ? planCounts.map(([name, count]) => <div key={name}><span>{name}</span><strong>{count}</strong><i><b style={{ width: `${clients.length ? (count / clients.length) * 100 : 0}%` }} /></i></div>) : <div className="crm-empty-inline">Немає реальних даних про тарифи.</div>}</div><div className="crm-breakdown-divider"/><div className="crm-analytics-summary"><div><span>Доступ завершується протягом 30 днів</span><strong>{expiring}</strong></div><div><span>Прив’язані вебакаунти</span><strong>{withWebAccount}</strong></div></div><button className="crm-card-link" onClick={() => onNavigate('clients')}>Відкрити клієнтів <ArrowRight size={15}/></button></section></div>
    <div className="crm-analytics-row crm-analytics-bottom"><section className="crm-glass-panel crm-breakdown-panel"><div className="crm-panel-heading"><div><h2>Перший вхід у BrokerAudit</h2><p>За даними Supabase Auth</p></div><span className="crm-panel-icon"><Activity size={18}/></span></div><div className="crm-breakdown-row"><div><span>Ще не заходили</span><strong>{neverOpened} / {clients.length}</strong></div><span className="crm-breakdown-track"><i className="tone-amber" style={{width:`${clients.length ? (neverOpened / clients.length) * 100 : 0}%`}}/></span></div><div className="crm-breakdown-row"><div><span>Вже входили</span><strong>{Math.max(0, withWebAccount - neverOpened)} / {clients.length}</strong></div><span className="crm-breakdown-track"><i className="tone-teal" style={{width:`${clients.length ? (Math.max(0, withWebAccount - neverOpened) / clients.length) * 100 : 0}%`}}/></span></div></section><section className="crm-glass-panel crm-breakdown-panel"><div className="crm-panel-heading"><div><h2>Джерела SyncAI</h2><p>Звернення за каналами надходження</p></div><span className="crm-panel-icon"><Workflow size={18}/></span></div>{[{name:'AI-діагностика',key:'syncai_ai_diagnostic_leads',page:'syncai'},{name:'Автоматизація',key:'automation_leads',page:'automation'},{name:'Ручні ліди',key:'leads',page:'manual'}].map((source)=>{const count=items.filter((item)=>item.sourceTable===source.key).length;return <button className="crm-breakdown-source" key={source.key} onClick={()=>onNavigate(source.page)}><span>{source.name}</span><strong>{count}</strong><ArrowUpRight size={15}/></button>})}</section></div>
  </>;
}


const PROSPECT_INITIAL = { company: '', name: '', email: '', phone: '', website: '', city: '', industry: '', priority: 'B', status: 'prospect', notes: '' };

function ProspectAddModal({ onClose, onCreate, busy, error }) {
  const [form, setForm] = useState(PROSPECT_INITIAL);
  const input = (name, label, type = 'text', placeholder = '') => <label className="crm-prospect-field"><span>{label}</span><input type={type} placeholder={placeholder} value={form[name]} onChange={event => setForm(current => ({ ...current, [name]: event.target.value }))}/></label>;
  return <div className="crm-modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><section className="crm-prospect-modal" role="dialog" aria-modal="true" aria-label="Додати потенційного клієнта"><header><div><span>Ручне додавання</span><h2>Новий контакт SyncAI</h2><p>Зберігається у public.leads, а не в BrokerAudit.</p></div><button className="crm-icon-button" onClick={onClose} aria-label="Закрити"><X size={20}/></button></header><form onSubmit={event => {event.preventDefault(); onCreate(form);}}><div className="crm-prospect-form-grid">{input('company', 'Компанія *', 'text','Назва компанії')}{input('name','Контактна особа','text','Необов’язково')}{input('email','Email','email','contact@company.com')}{input('phone','Телефон','tel','+380...')}{input('website','Сайт','url','https://...')}{input('city','Місто')}{input('industry','Ніша / галузь')}<label className="crm-prospect-field"><span>Пріоритет</span><select value={form.priority} onChange={event => setForm(current => ({...current,priority:event.target.value}))}><option value="A">A · високий</option><option value="B">B · середній</option><option value="C">C · низький</option></select></label><label className="crm-prospect-field"><span>Етап контакту</span><select value={form.status} onChange={event => setForm(current => ({...current,status:event.target.value}))}><option value="prospect">Не звертались</option><option value="new">Новий</option><option value="contacted">Зв’язалися</option><option value="qualified">Спілкуємось</option><option value="won">Клієнт</option><option value="lost">Втрачено</option></select></label><label className="crm-prospect-field crm-prospect-wide"><span>Нотатки / наступний крок</span><textarea rows={3} value={form.notes} onChange={event => setForm(current => ({...current,notes:event.target.value}))} placeholder="Що перевірити або кому написати…"/></label></div>{error && <p className="crm-prospect-error">{error}</p>}<footer><button className="crm-secondary-button" type="button" onClick={onClose}>Скасувати</button><button className="crm-primary-action" type="submit" disabled={busy || !form.company.trim()}><Plus size={17}/>{busy ? 'Зберігаємо…' : 'Додати до CRM'}</button></footer></form></section></div>;
}

function CsvImportModal({ onClose, onImport, busy, error }) {
  const [csvText, setCsvText] = useState('');
  const [filename, setFilename] = useState('');
  const [preview, setPreview] = useState(null);
  const [localError, setLocalError] = useState('');
  async function pick(event) {
    const file = event.target.files?.[0];
    setPreview(null); setLocalError('');
    if (!file) return;
    if (file.size > 1_500_000) {setLocalError('Файл має бути до 1,5 МБ.');return;}
    setFilename(file.name); setCsvText(await file.text());
  }
  async function submit(previewOnly) {
    try { setLocalError(''); const result = await onImport({ csvText, filename, preview: previewOnly }); if (previewOnly) setPreview(result); else onClose(); }
    catch (ex) {setLocalError(ex.message);}
  }
  return <div className="crm-modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><section className="crm-prospect-modal" role="dialog" aria-modal="true" aria-label="Масовий імпорт CSV"><header><div><span>Масове додавання</span><h2>Імпорт компаній із CSV</h2><p>Перевіряємо дублікати перед збереженням.</p></div><button className="crm-icon-button" onClick={onClose}><X size={20}/></button></header><div className="crm-import-body"><label className="crm-upload-zone"><FileUp size={33}/><strong>{filename || 'Вибрати CSV-файл'}</strong><span>UTF-8 · до 1,5 МБ · до 1000 компаній</span><input type="file" accept=".csv,text/csv" onChange={pick}/></label>{(localError || error) && <p className="crm-prospect-error">{localError || error}</p>}{preview && <div className="crm-import-summary"><div className="crm-import-counters"><span>У CSV <strong>{preview.total}</strong></span><span>Нових <strong>{preview.wouldAdd}</strong></span><span>Дублі <strong>{preview.duplicates}</strong></span></div><div className="crm-import-preview">{preview.sample?.map((lead,index) => <div key={index}><strong>{lead.company}</strong><small>{lead.city || '—'} · {lead.email || lead.phone || lead.website}</small><span>{lead.priority || '—'}</span></div>)}</div><p>Всі поля «публічний факт», гіпотеза, скрипт звернення та наступний крок збережуться в картці контакту.</p></div>}</div><footer><button className="crm-secondary-button" onClick={onClose}>Закрити</button>{!preview ? <button className="crm-primary-action" disabled={!csvText || busy} onClick={() => submit(true)}><Search size={17}/>{busy ? 'Перевірка…' : 'Перевірити CSV'}</button> : <button className="crm-primary-action" disabled={!preview.wouldAdd || busy} onClick={() => submit(false)}><FileUp size={17}/>{busy ? 'Імпортуємо…' : `Імпортувати ${preview.wouldAdd} компаній`}</button>}</footer></section></div>;
}

const NAV_GROUPS = [
  { label: 'Робочий простір', links: [
    ['dashboard', 'Огляд', LayoutDashboard],
    ['funnel', 'Воронки', GitBranch],
    ['campaigns', 'Кампанії', KanbanSquare],
    ['cohorts', 'Когорти', Grid3X3],
    ['analytics', 'Аналітика', BarChart3],
  ] },
  { label: 'BrokerAudit', links: [['clients', 'Клієнти', Building2]] },
  { label: 'SyncAI', links: [
    ['syncai', 'AI-діагностика', Sparkles],
    ['automation', 'Автоматизація', Workflow],
    ['manual', 'Ручні ліди', Users],
  ] },
];

export default function CRMApp() {
  const configMissing = !isConfigured;
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [items, setItems] = useState([]);
  const [clients, setClients] = useState([]);
  const [totals, setTotals] = useState({ all: 0, diagnostic: 0, automation: 0, manual: 0 });
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connectionState, setConnectionState] = useState('connecting');
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [prospectModal, setProspectModal] = useState(null);
  const [prospectBusy, setProspectBusy] = useState(false);
  const [prospectError, setProspectError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState('dashboard');
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [companyTypeFilter, setCompanyTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [qualificationFilter, setQualificationFilter] = useState('all');
  const [clientQuery, setClientQuery] = useState('');
  const [clientPlanFilter, setClientPlanFilter] = useState('all');
  const [clientAccessFilter, setClientAccessFilter] = useState('all');
  const [analyticsRange, setAnalyticsRange] = useState(90);
  const [selectedLead, setSelectedLead] = useState(null);
  const [selectedClient, setSelectedClient] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [syncedAt, setSyncedAt] = useState(null);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const lastAutomaticSync = useRef(0);
  const [now,setNow] = useState(()=>Date.now());
  const [onlyFollowUps,setOnlyFollowUps] = useState(false);
  const leadMutationRevision = useRef(0);
  useEffect(()=>{const tick=()=>setNow(Date.now());const timer=window.setInterval(tick,30000);window.addEventListener('focus',tick);return()=>{window.clearInterval(timer);window.removeEventListener('focus',tick);};},[]);

  const loadFromServer = useCallback(async (token, quiet = false) => {
    lastAutomaticSync.current = Date.now();
    const revision = leadMutationRevision.current;
    if (!quiet) setLoading(true);
    try {
      // Product data are loaded independently: a SyncAI table error must not hide BrokerAudit clients.
      const [leadResult, clientResult] = await Promise.allSettled([requestLeads(token), requestClients(token)]);
      const errors = [];
      if (leadResult.status === 'fulfilled') {
        if (revision === leadMutationRevision.current) {
          const fresh = leadResult.value.items || [];
          setItems(fresh);
          setSelectedLead(current=>current ? fresh.find(item=>item.id===current.id&&item.sourceTable===current.sourceTable)||current : current);
        }
        setTotals(leadResult.value.totals || { all: (leadResult.value.items || []).length });
      } else {
        errors.push(`SyncAI: ${leadResult.reason?.message || 'не вдалося завантажити заявки'}`);
      }
      if (clientResult.status === 'fulfilled') {
        setClients(clientResult.value.clients || []);
      } else {
        errors.push(`BrokerAudit: ${clientResult.reason?.message || 'не вдалося завантажити клієнтів'}`);
      }
      setSyncedAt(new Date().toISOString());
      if (errors.length) {
        setError(errors.join(' · '));
        setConnectionState(leadResult.status === 'fulfilled' || clientResult.status === 'fulfilled' ? 'partial' : 'error');
      } else {
        setError('');
        setConnectionState('connected');
      }
      return errors.length === 0;
    } catch (loadError) {
      setError(loadError.message || 'Не вдалося синхронізувати робочий простір.');
      setConnectionState('error');
      return false;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (configMissing) { setAuthReady(true); setLoading(false); return undefined; }
    let active = true;
    const initialize = async () => {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      const currentSession = data?.session || null;
      setSession(currentSession);
      setUser(currentSession?.user || null);
      if (currentSession?.access_token) await loadFromServer(currentSession.access_token);
      else setLoading(false);
      setAuthReady(true);
    };
    initialize();
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setUser(nextSession?.user || null);
      if (!nextSession) {
        setItems([]);
        setClients([]);
        setTotals({ all: 0, diagnostic: 0, automation: 0, manual: 0 });
        setLoading(false);
      }
    });
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [configMissing, loadFromServer]);

  useEffect(() => {
    if (configMissing || !session?.access_token) return undefined;
    let refreshInProgress = false;
    const refreshData = async () => {
      if (document.visibilityState !== 'visible' || refreshInProgress) return;
      if (Date.now() - lastAutomaticSync.current < 60000) return;
      refreshInProgress = true;
      try { await loadFromServer(session.access_token, true); }
      finally { refreshInProgress = false; }
    };
    // Keep server polling unobtrusive: frequent complete refreshes restarted animations
    // and caused lag on large pipelines. Manual refresh and focus refresh remain intact.
    const timer = window.setInterval(refreshData, 60000);
    window.addEventListener('focus', refreshData);
    document.addEventListener('visibilitychange', refreshData);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshData);
      document.removeEventListener('visibilitychange', refreshData);
    };
  }, [configMissing, session?.access_token, loadFromServer]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Never show hundreds of raw CSV industry strings as separate menu entries.
  // These 4 stable directions are only a visual grouping; raw data is untouched.
  const companyDirections = useMemo(() => companyGroupCounts(items), [items]);
  const manualLeadCount = useMemo(() => items.filter(lead => lead.sourceTable === 'leads').length, [items]);
  const aiLeadCount = useMemo(() => items.filter(lead => lead.sourceTable === 'syncai_ai_diagnostic_leads').length, [items]);
  const automationLeadCount = useMemo(() => items.filter(lead => lead.sourceTable === 'automation_leads').length, [items]);

  const dueItems = useMemo(()=>prioritizeFollowUps(items.filter(lead=>followUpDue(lead,now)),now),[items,now]);
  const sourceDueCount = useMemo(()=>dueItems.filter(lead=>(sourceFilter==='all'||lead.sourceTable===sourceFilter)&&(sourceFilter!=='leads'||companyTypeFilter==='all'||companyGroupKey(lead)===companyTypeFilter)).length,[dueItems,sourceFilter,companyTypeFilter]);
  const filteredItems = useMemo(() => prioritizeFollowUps(items.filter((lead) => {
    const haystack = [lead.name, lead.company, lead.contactValue, lead.sourceLabel, lead.sourceValue, lead.industry, lead.mainProblem, lead.email, lead.phone, lead.city, lead.notes].filter(Boolean).join(' ').toLowerCase();
    return (!onlyFollowUps || followUpDue(lead,now)) && (!query || haystack.includes(query.toLowerCase()))
      && (sourceFilter === 'all' || lead.sourceTable === sourceFilter)
      && (sourceFilter !== 'leads' || companyTypeFilter === 'all' || companyGroupKey(lead) === companyTypeFilter)
      && (statusFilter === 'all' || lead.status === statusFilter)
      && (qualificationFilter === 'all' || (sourceFilter === 'leads' ? String(lead.priority || '').toLowerCase() === qualificationFilter : lead.qualification === qualificationFilter));
  }), now), [items, query, sourceFilter, statusFilter, qualificationFilter, companyTypeFilter, onlyFollowUps, now]);

  const filteredClients = useMemo(() => clients.filter((client) => {
    const haystack = [clientName(client), client.username, client.email, client.phone, client.chat_id, client.plan_status].filter(Boolean).join(' ').toLowerCase();
    const access = clientAccess(client).label;
    return (!clientQuery || haystack.includes(clientQuery.toLowerCase()))
      && (clientPlanFilter === 'all' || String(client.plan_status || '').toLowerCase() === clientPlanFilter)
      && (clientAccessFilter === 'all' || access === clientAccessFilter);
  }), [clients, clientQuery, clientPlanFilter, clientAccessFilter]);

  async function login(email, password) {
    setLoginBusy(true);
    setError('');
    const { data, error: loginError } = await supabase.auth.signInWithPassword({ email, password });
    if (loginError || !data?.session) {
      setError(loginError?.message || 'Не вдалося увійти.');
      setLoginBusy(false);
      return;
    }
    setSession(data.session);
    setUser(data.session.user);
    const ok = await loadFromServer(data.session.access_token);
    if (ok) setNotice('Підключено до Supabase');
    setLoginBusy(false);
  }

  async function logout() {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setItems([]);
    setClients([]);
    setSelectedLead(null);
    setSelectedClient(null);
    setError('');
  }

  async function refresh() {
    if (!session?.access_token) return;
    setRefreshing(true);
    const ok = await loadFromServer(session.access_token, true);
    if (ok) setNotice('BrokerAudit та SyncAI синхронізовано з Supabase');
  }

  async function updateLead(lead, patch) {
    const key = `${lead.sourceTable}:${lead.id}`;
    setBusyId(key);
    leadMutationRevision.current++;
    try {
      const response = await fetch('/api/crm/leads', {
        method:'PATCH', headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},
        body:JSON.stringify({sourceTable:lead.sourceTable,id:lead.id,...patch}),
      });
      const payload=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(payload.error||'Не вдалося оновити клієнта.');
      leadMutationRevision.current++;
      setItems(current=>current.map(item=>item.id===lead.id&&item.sourceTable===lead.sourceTable?payload.item:item));
      setSelectedLead(current=>current?.id===lead.id&&current.sourceTable===lead.sourceTable?payload.item:current);
      setNow(Date.now());
      setNotice(patch.action ? 'Follow-up збережено' : patch.status==='contacted'&&payload.item.followUpAt ? 'Статус та нагадування збережено' : 'Статус збережено в Supabase');
      return payload.item;
    } finally {setBusyId('');}
  }
  async function changeStatus(lead,status) {
    if(lead.status===status)return;
    try {await updateLead(lead,{status});} catch(e){setError(e.message);}
  }
  async function changeFollowUp(lead,action,at) {return updateLead(lead,{action,at});}

  async function createProspect(form) {
    setProspectBusy(true); setProspectError('');
    try {
      const response = await fetch('/api/crm/prospects', { method: 'POST', headers: {'Content-Type':'application/json', Authorization:`Bearer ${session.access_token}`}, body: JSON.stringify(form) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Не вдалося створити контакт.');
      setProspectModal(null);
      setNotice(`Збережено: ${payload.company}`);
      await loadFromServer(session.access_token, true);
    } catch (e) {setProspectError(e.message);} finally {setProspectBusy(false);}
  }

  async function importProspects(request) {
    setProspectBusy(true); setProspectError('');
    try {
      const response = await fetch('/api/crm/prospects/import', { method: 'POST', headers: {'Content-Type':'application/json', Authorization:`Bearer ${session.access_token}`}, body: JSON.stringify(request) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.invalid?.length ? `${payload.error} ${payload.invalid.map(x=>`рядок ${x.rowNumber}: ${x.reason}`).join(' · ')}` : payload.error || 'Помилка імпорту');
      if (!request.preview) {setNotice(`Імпортовано: ${payload.added}; пропущено дублів: ${payload.duplicates}`); await loadFromServer(session.access_token, true);}
      return payload;
    } finally {setProspectBusy(false);}
  }

  function navigate(nextPage) {
    const apply = () => {
      setPage(nextPage);
      setMobileNavOpen(false);
      setGlobalSearchOpen(false);
      setNotificationsOpen(false);
      setQuery('');
      setOnlyFollowUps(false);
      setStatusFilter('all');
      setQualificationFilter('all');
      if (nextPage === 'syncai') setSourceFilter('syncai_ai_diagnostic_leads');
      else if (nextPage === 'automation') setSourceFilter('automation_leads');
      else if (nextPage === 'manual') setSourceFilter('leads');
      else setSourceFilter('all');
    };
    // Avoid startViewTransition snapshotting the entire dashboard: costly for long tables.
    // A lightweight CSS transition on the new page is sufficient.
    apply();
  }

  useEffect(() => {
    const handleKeyboard = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();setGlobalSearchOpen(open => !open);
      }
      if (event.key === 'Escape') {setMobileNavOpen(false);setGlobalSearchOpen(false);setNotificationsOpen(false);setSelectedLead(null);setSelectedClient(null);setProspectModal(null);}
    };
    window.addEventListener('keydown', handleKeyboard);
    return () => window.removeEventListener('keydown', handleKeyboard);
  }, []);

  const globalResults = (() => {
    const q=globalSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const leadMatches=items.filter(lead => [lead.name,lead.company,lead.email,lead.phone,lead.industry,lead.sourceLabel].filter(Boolean).join(' ').toLowerCase().includes(q)).slice(0,7).map(lead=>({type:'lead',lead,label:lead.company||lead.name||'Без назви',meta:lead.sourceLabel}));
    const clientMatches=clients.filter(client=>[clientName(client),client.email,client.phone,client.username].filter(Boolean).join(' ').toLowerCase().includes(q)).slice(0,7).map(client=>({type:'client',client,label:clientName(client),meta:'BrokerAudit'}));
    return [...clientMatches,...leadMatches].slice(0,10);
  })();

  if (configMissing) return <main className="crm-setup-screen"><section className="crm-setup-card"><span className="crm-brand-icon"><Database size={22}/></span><span className="crm-eyebrow">CLIENT WORKSPACE · SETUP</span><h1>Підключення Supabase</h1><p>Реальні дані не завантажуються, доки не налаштовано змінні середовища. Демонстраційні записи вимкнені, щоб не плутати їх із клієнтами з бази.</p><pre>{'NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co\nNEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...\nSUPABASE_SERVICE_ROLE_KEY=sb_secret_...'}</pre><ol><li>Збережи файл <b>.env.local</b> у корені проєкту.</li><li>Повністю зупини Next.js та запусти <b>npm run dev</b> знову.</li><li>Увійди через Supabase Auth адміністраторським акаунтом.</li></ol></section></main>;

  if (!authReady || loading && !session) {
    return <main className="crm-loading-screen"><span className="crm-loading-glass"><LoaderCircle className="crm-spin" size={25} /></span><strong>Підключаємо робочий простір</strong><p>Перевіряємо захищену сесію та джерела даних…</p></main>;
  }

  if (!session) return <AuthPanel onLogin={login} busy={loginBusy} error={error} />;

  const displayName = user?.email || 'Адміністратор';
  const pageTitle = ({ dashboard: 'Огляд', funnel:'Воронки', campaigns:'Кампанії', cohorts:'Когорти', clients: 'BrokerAudit · Клієнти', syncai: 'SyncAI · AI-діагностика', automation: 'SyncAI · Автоматизація', manual: 'SyncAI · Ручні ліди', analytics: 'Аналітика' })[page] || 'Огляд';
  const pageSourceTitle = page === 'syncai' ? 'AI-діагностика' : page === 'automation' ? 'Запити на автоматизацію' : 'Ручні ліди';

  return (
    <div className="crm-liquid-shell">
      <aside className={`crm-sidebar ref-rail ${mobileNavOpen ? 'crm-sidebar-open' : ''}`} id="crm-navigation">
        <button type="button" className="crm-workspace-brand" onClick={() => navigate('dashboard')}>
          <img src="/client-workspace-mark.png" alt="" width={32} height={32}/>
          <strong>Client Workspace</strong>
        </button>
        <nav className="crm-workspace-nav" aria-label="Основна навігація">
          {NAV_GROUPS.map(({ label, links }) => (
            <div className="crm-nav-group" key={label}>
              <span className="crm-nav-label">{label}</span>
              {links.map(([id, text, Icon]) => (
                <button type="button" key={id} className="crm-nav-button" aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}>
                  <Icon size={17} aria-hidden="true"/>
                  <span>{text}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="crm-nav-account">
          <span className="crm-account-name" title={displayName}>{displayName}</span>
          <button type="button" className="crm-nav-button" onClick={logout}><LogOut size={17}/> Вийти</button>
        </div>
        <button className="crm-mobile-close ref-rail-close" onClick={() => setMobileNavOpen(false)} aria-label="Закрити меню"><X size={19}/></button>
      </aside>
      {mobileNavOpen && <button className="crm-mobile-backdrop" aria-label="Закрити меню" onClick={() => setMobileNavOpen(false)} />}
      <main className="crm-main">
        <header className="crm-topbar ref-header">
          <div className="ref-header-left"><button className="crm-menu-button ref-menu-button" onClick={()=>setMobileNavOpen(true)} aria-label="Відкрити меню" aria-controls="crm-navigation" aria-expanded={mobileNavOpen}><Menu size={20}/></button><strong>{pageTitle}</strong></div>
          <button type="button" className="ref-global-search" onClick={()=>{setGlobalSearchOpen(true);setGlobalSearchQuery('');}}><Search size={16}/><span>Пошук у CRM</span><kbd>Ctrl / ⌘ K</kbd></button>
          <div className="ref-header-right">
            <span className={`ref-online-pill ${connectionState==='connected'?'':'ref-not-connected'}`}><i/>{connectionState==='connected'?'Підключено':connectionState==='partial'?'Часткові дані':connectionState==='error'?'Немає зв’язку':'Синхронізація'}</span>
            <button className="ref-icon-btn" onClick={refresh} aria-label="Оновити дані" title="Оновити"><RefreshCw size={17} className={refreshing?'crm-spin':''}/></button>
            <div className="ref-notif-wrap"><button className="ref-icon-btn" onClick={()=>setNotificationsOpen(open=>!open)} aria-label="Сповіщення" aria-expanded={notificationsOpen}><Bell size={17}/>{(dueItems.length>0||items.some(x=>x.status==='new'))&&<i className={`ref-notif-dot ${dueItems.length?'crm-follow-up-dot':''}`}/>}</button>{notificationsOpen&&<div className="ref-notif-popover"><strong>Потребують уваги</strong>{dueItems.length>0&&<div className="crm-follow-up-notifications"><b><Bell size={15}/> Follow-up: {dueItems.length}</b>{dueItems.slice(0,5).map(lead=><button key={`${lead.sourceTable}:${lead.id}`} onClick={()=>{navigate(lead.sourceTable==='leads'?'manual':lead.sourceTable==='automation_leads'?'automation':'syncai');setSelectedLead(lead);}}>{lead.company||lead.name}<ArrowRight size={14}/></button>)}<button onClick={()=>navigate('campaigns')}>Усі нагадування на дошці <ArrowRight size={14}/></button></div>}<p>{items.filter(x=>x.status==='new').length} нових заявок SyncAI</p><button onClick={()=>navigate('syncai')}>Перейти до заявок <ArrowRight size={14}/></button></div>}</div>
            <button className="ref-create-btn" onClick={()=>{setProspectError('');setProspectModal('manual')}}><Plus size={17}/><span>Новий контакт</span></button>
          </div>
        </header>
        <div className="crm-content ref-content">
          <div className="ref-view-stage" key={page}>
          {error && <div className="crm-global-error"><CircleAlert size={17} /><span>{error}</span><button onClick={() => setError('')}><X size={15} /></button></div>}
          {page === 'dashboard' && <ReferenceOverview items={items} clients={clients} onOpenLead={setSelectedLead} onOpenClient={setSelectedClient} onNavigate={navigate} /> }
          {page === 'funnel' && <ReferenceFunnel items={items} clients={clients} onNavigate={navigate} />}
          {page === 'campaigns' && <ReferenceCampaigns items={items} now={now} onOpenLead={setSelectedLead} onStatusChange={changeStatus} onNavigate={navigate} busyId={busyId} />}
          {page === 'cohorts' && <ReferenceCohorts items={items} clients={clients} onNavigate={navigate} />}
          {page === 'clients' && <>
            <div className="crm-page-heading"><div><span className="crm-eyebrow">BROKERAUDIT · CLIENT BASE</span><h1>Клієнти BrokerAudit <span className="crm-count-chip">{filteredClients.length}</span></h1><p>Тарифи, доступ та активність клієнтів.</p></div><div className="crm-last-sync"><span>Остання синхронізація</span><strong>{syncedAt ? formatDateTime(syncedAt) : 'Ще не виконувалась'}</strong></div></div>
            <div className="crm-client-kpis"><div><span>Усього клієнтів</span><strong>{clients.length}</strong></div><div><span>Чинний доступ</span><strong>{clients.filter((client) => clientAccess(client).label === 'Активний').length}</strong></div><div className="crm-new-client-kpi"><span>Ще не заходили</span><strong>{clients.filter((client) => client.never_opened).length}</strong></div><div><span>З вебакаунтом</span><strong>{clients.filter((client) => client.auth_user_found).length}</strong></div></div>
            <section className="crm-glass-panel crm-client-filters"><div className="crm-search-box"><Search size={18}/><input value={clientQuery} onChange={(event) => setClientQuery(event.target.value)} placeholder="Пошук за ім’ям, email, телефоном або ID…"/></div><div className="crm-filter-select"><select value={clientPlanFilter} onChange={(event) => setClientPlanFilter(event.target.value)}><option value="all">Усі тарифи</option>{[...new Set(clients.map((client) => String(client.plan_status || '').toLowerCase()).filter(Boolean))].sort().map((plan) => <option key={plan} value={plan}>{plan.toUpperCase()}</option>)}</select><ChevronDown size={15}/></div><div className="crm-filter-select"><select value={clientAccessFilter} onChange={(event) => setClientAccessFilter(event.target.value)}><option value="all">Будь-який доступ</option><option value="Активний">Активний</option><option value="Завершився">Завершився</option><option value="Обмежений">Обмежений</option><option value="Без дати">Без дати</option></select><ChevronDown size={15}/></div><button className="crm-clear-filters" onClick={() => { setClientQuery(''); setClientPlanFilter('all'); setClientAccessFilter('all'); }}>Скинути</button></section>
            <section className="crm-glass-panel crm-client-list-panel"><div className="crm-table-header"><div><h2>База клієнтів</h2><p>{filteredClients.length} записів · Email, телефон, дата реєстрації та перший вхід · реальні дані</p></div><span className="crm-table-total"><Database size={15}/> {clients.length} у базі</span></div><ClientTable clients={filteredClients} onOpen={setSelectedClient}/></section>
          </>}
          {(page === 'syncai' || page === 'automation' || page === 'manual') && <>
            <nav className="crm-direction-source-nav" aria-label="Швидке перемикання потоків SyncAI">
              {[
                { id:'syncai', label:'AI-діагностика', count:aiLeadCount, icon:<Sparkles size={16}/> },
                { id:'automation', label:'Автоматизація', count:automationLeadCount, icon:<Workflow size={16}/> },
                { id:'manual', label:'Ручні ліди', count:manualLeadCount, icon:<Users size={16}/> },
              ].map(option => <button type="button" key={option.id} onClick={() => navigate(option.id)} className={`crm-direction-source-tab ${page === option.id ? 'is-active' : ''}`} aria-current={page === option.id ? 'page' : undefined}>{option.icon}<span>{option.label}</span><b>{option.count}</b></button>)}
            </nav>

            <div className="crm-page-heading crm-leads-heading"><div><span className="crm-eyebrow">SYNCAI · SALES PIPELINE</span><h1>{pageSourceTitle} <span className="crm-count-chip">{filteredItems.length}</span></h1><p>{page === 'syncai' ? 'Звернення, створені AI-діагностикою SyncAI.' : page === 'automation' ? 'Окремий потік запитів на автоматизацію від SyncAI.' : 'Контакти для вихідних продажів і повторних звернень.'}</p></div><div className="crm-last-sync"><span>Остання синхронізація</span><strong>{syncedAt ? formatDateTime(syncedAt) : 'Ще не виконувалась'}</strong></div></div>
            {page === 'manual' && <div className="crm-prospect-toolbar"><div><strong>База контактів SyncAI</strong><span>Ручні та імпортовані компанії · {filteredItems.length} у списку</span></div><div><button className="crm-import-action" onClick={() => {setProspectError('');setProspectModal('csv');}}><FileUp size={19}/> Імпорт CSV</button><button className="crm-primary-action" onClick={() => {setProspectError('');setProspectModal('manual');}}><Plus size={19}/> Додати контакт</button></div></div>}
            {page === 'manual' && <section className="crm-company-directions" aria-label="Напрями і типи компаній">
              <div className="crm-company-directions-heading">
                <div><span className="crm-directions-kicker">SYNCAI / НАПРЯМИ</span><h2>Напрями бізнесу</h2><p>Групуйте контакти за напрямом бізнесу.</p></div>
                
              </div>
              <div className="crm-direction-bar-wrap">
                <div className="crm-direction-scroller" role="group" aria-label="Оберіть напрям компаній">
                  <button type="button" aria-pressed={companyTypeFilter === 'all'} className={`crm-direction-chip ${companyTypeFilter === 'all' ? 'is-active' : ''}`} onClick={() => setCompanyTypeFilter('all')}><Layers size={15}/><span>Усі напрями</span><b>{manualLeadCount}</b></button>
                  {companyDirections.map(direction => <button type="button" key={direction.key} aria-pressed={companyTypeFilter === direction.key} className={`crm-direction-chip ${companyTypeFilter === direction.key ? 'is-active' : ''}`} title={direction.label} onClick={() => setCompanyTypeFilter(direction.key)}><span>{direction.short}</span><b>{direction.count}</b></button>)}
                </div>
              </div>
            </section>}
            <div className="crm-follow-up-filter"><button type="button" aria-pressed={onlyFollowUps} className={onlyFollowUps?'is-active':''} onClick={()=>{setOnlyFollowUps(v=>!v);if(!onlyFollowUps){setQuery('');setStatusFilter('all');setQualificationFilter('all');}}}><Bell size={17}/>Потрібен follow-up <b>{sourceDueCount}</b></button><span>Контакти, які потребують повторного повідомлення, автоматично першими у списку.</span></div>
            <section className="crm-glass-panel crm-filters-panel"><div className="crm-search-box"><Search size={18}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Пошук за ім’ям, компанією, email…"/></div>
              <div className="crm-filter-select"><Filter size={16}/><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Усі статуси</option>{Object.entries(STATUS_LABELS).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select><ChevronDown size={15}/></div><div className="crm-filter-select"><select value={qualificationFilter} onChange={(event) => setQualificationFilter(event.target.value)}><option value="all">Усі пріоритети</option>{page === 'manual' ? <><option value="a">A · високий</option><option value="b">B · середній</option><option value="c">C · низький</option></> : <><option value="hot">HOT</option><option value="warm">WARM</option><option value="cold">COLD</option></>}</select><ChevronDown size={15}/></div><button className="crm-clear-filters" onClick={() => { setQuery(''); setStatusFilter('all'); setQualificationFilter('all'); setCompanyTypeFilter('all'); setOnlyFollowUps(false); }}>Скинути</button></section>
            <section className="crm-glass-panel crm-table-panel"><div className="crm-table-header"><div><h2>{pageSourceTitle}</h2><p>{filteredItems.length} записів · статуси зберігаються у вихідній таблиці Supabase{page === 'manual' && companyTypeFilter !== 'all' ? ` · Тип: ${companyDirections.find(d => d.key === companyTypeFilter)?.label || '—'}` : ''}</p></div><span className="crm-table-total"><Database size={15}/> {filteredItems.length} записів</span></div><div className="crm-category-results"><LeadTable now={now} items={filteredItems} onOpen={setSelectedLead} onStatusChange={changeStatus} busyId={busyId}/></div></section>
          </>}
          {page === 'analytics' && <AnalyticsPage clients={clients} items={items} range={analyticsRange} onRangeChange={setAnalyticsRange} onNavigate={navigate}/>}
          </div>
          <footer className="crm-footer"><span>Client Workspace · Operations Desk</span><span>{syncedAt ? `Синхронізовано: ${formatDateTime(syncedAt)}` : 'Очікує синхронізації'}</span></footer>
        </div>
      </main>
      {globalSearchOpen && <div className="ref-search-backdrop" onMouseDown={e=>e.target===e.currentTarget&&setGlobalSearchOpen(false)}><section className="ref-search-dialog" role="dialog" aria-modal="true" aria-label="Пошук"><div className="ref-search-dialog-input"><Search size={20}/><input autoFocus placeholder="Пошук за ім'ям, компанією, email або телефоном…" value={globalSearchQuery} onChange={e=>setGlobalSearchQuery(e.target.value)} /><button onClick={()=>setGlobalSearchOpen(false)} aria-label="Закрити"><X size={18}/></button></div><div className="ref-search-results">{globalSearchQuery.trim() ? (globalResults.length ? globalResults.map((res,index)=><button key={`${res.type}-${res.type==='client'?res.client.chat_id:`${res.lead.sourceTable}-${res.lead.id}`}`} onClick={()=>{setGlobalSearchOpen(false);if(res.type==='lead'){navigate(res.lead.sourceTable==='automation_leads'?'automation':res.lead.sourceTable==='leads'?'manual':'syncai');setSelectedLead(res.lead);}else{navigate('clients');setSelectedClient(res.client);}}}><span className="ref-search-result-icon">{res.type==='lead'?<Sparkles size={17}/>:<Building2 size={17}/>}</span><span><strong>{res.label}</strong><small>{res.meta}</small></span><ArrowRight size={15}/></button>) : <p>Нічого не знайдено</p>) : <p>Введіть запит, щоб знайти реального клієнта або заявку.</p>}</div><footer>Глобальний пошук <kbd>Esc</kbd> закрити</footer></section></div>}
      {prospectModal === 'manual' && <ProspectAddModal onClose={() => setProspectModal(null)} onCreate={createProspect} busy={prospectBusy} error={prospectError}/>}
      {prospectModal === 'csv' && <CsvImportModal onClose={() => setProspectModal(null)} onImport={importProspects} busy={prospectBusy} error={prospectError}/>}
      {selectedLead && <LeadDetails now={now} onFollowUp={changeFollowUp} lead={selectedLead} onClose={() => setSelectedLead(null)} onStatusChange={changeStatus} busy={busyId === `${selectedLead.sourceTable}:${selectedLead.id}`}/>}
      {selectedClient && <ClientDetails client={selectedClient} onClose={() => setSelectedClient(null)}/>}
      {notice && <div className="crm-toast"><Check size={17}/>{notice}<button onClick={() => setNotice('')}><X size={14}/></button></div>}
    </div>
  );
}
