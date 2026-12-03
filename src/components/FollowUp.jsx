'use client';

import { useEffect, useState } from 'react';
import { Bell, CalendarDays, Check, Clock3, Send } from 'lucide-react';
import { defaultFollowUpAt, followUpDue, isFollowUpClosed, DEFAULT_FOLLOW_UP_DAYS } from '@/lib/follow-up.mjs';

const dateLabel = value => value ? new Intl.DateTimeFormat('uk-UA', {dateStyle:'medium',timeStyle:'short'}).format(new Date(value)) : '—';
function localInput(value) {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export function FollowUpBadge({lead, now}) {
  if (!lead.followUpAt || isFollowUpClosed(lead.status)) return null;
  const due = followUpDue(lead, now);
  return <span className={`crm-follow-up-badge ${due?'is-due':''}`} title={dateLabel(lead.followUpAt)}>{due?<Bell size={13}/>:<Clock3 size={13}/>}<span>{due?'Потрібен follow-up':`Follow-up: ${dateLabel(lead.followUpAt)}`}</span></span>;
}
export function FollowUpPanel({lead, now, busy, onAction}) {
  const [date,setDate]=useState(()=>localInput(lead.followUpAt||defaultFollowUpAt()));
  const [error,setError]=useState('');
  useEffect(()=>{setDate(localInput(lead.followUpAt||defaultFollowUpAt()));setError('');},[lead.id,lead.sourceTable,lead.followUpAt]);
  const due=followUpDue(lead,now), closed=isFollowUpClosed(lead.status);
  async function run(action, at) {
    setError('');
    try { await onAction(lead,action,at); }
    catch(e){setError(e.message||'Не вдалося зберегти нагадування.');}
  }
  return <section className={`crm-follow-up-panel ${due?'is-due':''}`}>
    <div className="crm-follow-up-heading"><span className="crm-follow-up-icon"><Bell size={20}/></span><div><h3>Follow-up · Наступний контакт</h3><p>{due?'Час повторно написати клієнту.':`Після контакту нагадування через ${DEFAULT_FOLLOW_UP_DAYS} календарні дні.`}</p></div><FollowUpBadge lead={lead} now={now}/></div>
    {!lead.followUpAvailable ? <p className="crm-follow-up-help">Для нагадувань виконайте supabase/migration_v6_follow_up.sql у Supabase.</p> : <>
      <div className="crm-follow-up-dates"><div><span>Останнє повідомлення / контакт</span><strong>{dateLabel(lead.lastContactAt)}</strong></div><div><span>Наступне нагадування</span><strong>{dateLabel(lead.followUpAt)}</strong></div></div>
      {closed ? <p className="crm-follow-up-help">Роботу завершено. Нагадування вимкнено.</p> : <><div className="crm-follow-up-actions"><button type="button" disabled={busy} onClick={()=>run('sent')}><Send size={16}/>Написав клієнту</button>{lead.followUpAt && <button type="button" disabled={busy} className="crm-follow-up-secondary" onClick={()=>run('clear')}><Check size={16}/>Отримав відповідь / Скасувати</button>}</div><form className="crm-follow-up-schedule" onSubmit={e=>{e.preventDefault();const d=new Date(date);if(!Number.isFinite(d.getTime())||d.getTime()<=Date.now()){setError('Оберіть майбутню дату та час.');return;}run('schedule',d.toISOString());}}><label><CalendarDays size={16}/>Власна дата <input aria-label="Дата наступного контакту" type="datetime-local" required value={date} onChange={e=>setDate(e.target.value)}/></label><button type="submit" disabled={busy}>Зберегти дату</button><button type="button" disabled={busy} onClick={()=>run('schedule',defaultFollowUpAt(Date.now(),1))}>+1 день</button></form></>}
    </>}
    {error && <p role="alert" className="crm-follow-up-error">{error}</p>}
  </section>;
}
