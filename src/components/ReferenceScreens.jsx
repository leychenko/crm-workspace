'use client';

import { useMemo, useState } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, BarChart3, Check, ChevronDown, Clock3,
  Ellipsis, Filter, GitBranch, Layers3, ListFilter, MoreHorizontal, MousePointer2,
  Plus, Search, ShieldCheck, Sparkles, TrendingUp, Users, Zap,
} from 'lucide-react';
import { FollowUpBadge } from './FollowUp';
import { followUpDue, prioritizeFollowUps } from '@/lib/follow-up.mjs';
import { companyGroupCounts, companyGroupKey } from '@/lib/company-groups.mjs';

const n = (value) => new Intl.NumberFormat('uk-UA').format(value || 0);
const labelFor = (status) => ({
  prospect: 'Не звертались', new: 'Новий', contacted: 'Зв’язались',
  qualified: 'Спілкуємось', pilot: 'Пілот', won: 'Клієнт', closed: 'Закрито',
  lost: 'Втрачено', spam: 'Спам',
}[status] || status || 'Новий');
const planLabel = (client) => String(client.plan_status || 'FREE').toUpperCase();
const dateLabel = (date) => date ? new Intl.DateTimeFormat('uk-UA', {day:'numeric', month:'short'}).format(new Date(date)) : '—';
const monthLabel = (date) => new Intl.DateTimeFormat('uk-UA',{month:'short',year:'2-digit'}).format(date);
const weekMS = 7 * 86400000;

function RoundAvatar({ text }) {
  const initials = String(text || '?').split(/\s+/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase();
  return <span className="ref-avatar">{initials}</span>;
}
function MiniBars({ values, color = 'blue' }) {
  const max = Math.max(1, ...values);
  return <div className={`ref-mini-bars ref-mini-bars-${color}`} aria-hidden="true">{values.map((value,i)=><span key={i} style={{height:`${Math.max(9,(value/max)*100)}%`}}/>)}</div>;
}
function PanelTitle({ overline, title, description, aside }) {
  return <header className="ref-panel-title"><div>{overline && <span className="ref-kicker">{overline}</span>}<h2>{title}</h2>{description && <p>{description}</p>}</div>{aside}</header>;
}
function StatBox({ label, value, icon: Icon, change, color='blue', onClick }) {
  const content = <><div className="ref-stat-heading"><span>{label}</span><Icon size={16}/></div><div className="ref-stat-value">{value}</div><div className="ref-stat-change"><span className={`ref-stat-dot ref-dot-${color}`}/>{change}</div></>;
  return onClick ? <button type="button" className={`ref-stat ref-stat-${color} ref-stat-clickable`} onClick={onClick}>{content}</button> : <article className={`ref-stat ref-stat-${color}`}>{content}</article>;
}
function SectionHeading({ eyebrow,title,subtitle,actions }) {
  return <div className="ref-page-heading"><div><span className="ref-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div>{actions && <div className="ref-page-actions">{actions}</div>}</div>;
}

function volumeByWeek(clients, items, weeks=12) {
  const now = Date.now();
  return Array.from({length:weeks},(_,i)=>{
    const to=now-(weeks-i-1)*weekMS;
    const from=to-weekMS;
    const inWeek=(x)=>x && new Date(x).getTime()>=from && new Date(x).getTime()<to;
    return {label:`${weeks-i} тиж.`,clients:clients.filter(x=>inWeek(x.created_at)).length,leads:items.filter(x=>inWeek(x.createdAt)).length};
  });
}
function TrendArea({clients,items}) {
  const periods=useMemo(()=>volumeByWeek(clients,items),[clients,items]);
  const max=Math.max(1,...periods.map(p=>Math.max(p.clients,p.leads)));
  const W=860,H=234,left=16,right=12,top=22,bottom=20;
  const xy=(value,index)=>[left+index*(W-left-right)/(periods.length-1),top+(H-top-bottom)*(1-value/max)];
  const path=(key)=>periods.map((p,i)=>`${i?'L':'M'} ${xy(p[key],i)[0]} ${xy(p[key],i)[1]}`).join(' ');
  const fill=(key)=>`${path(key)} L ${W-right} ${H-bottom} L ${left} ${H-bottom} Z`;
  return <div className="ref-trend"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Щотижнева динаміка реєстрацій та звернень">
    <defs><linearGradient id="ref-trend-fill-a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4c75fe" stopOpacity=".38"/><stop offset="1" stopColor="#4c75fe" stopOpacity="0"/></linearGradient><linearGradient id="ref-trend-fill-b" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#36dba9" stopOpacity=".24"/><stop offset="1" stopColor="#36dba9" stopOpacity="0"/></linearGradient></defs>
    {[0,1,2,3].map(i=><line key={i} x1="0" y1={top+(H-top-bottom)*i/3} x2={W} y2={top+(H-top-bottom)*i/3} className="ref-chart-gridline"/>)}
    <path d={fill('clients')} fill="url(#ref-trend-fill-a)"/><path d={fill('leads')} fill="url(#ref-trend-fill-b)"/>
    <path d={path('clients')} className="ref-line ref-line-blue"/><path d={path('leads')} className="ref-line ref-line-green"/>
    {periods.map((p,i)=><g key={i}><circle cx={xy(p.clients,i)[0]} cy={xy(p.clients,i)[1]} r="3.5" fill="#7892ff"><title>{p.clients} клієнтів</title></circle><circle cx={xy(p.leads,i)[0]} cy={xy(p.leads,i)[1]} r="3.5" fill="#3bd5aa"><title>{p.leads} заявок</title></circle></g>)}
  </svg><div className="ref-chart-ticks">{periods.filter((_,i)=>i%2===0).map((p,i)=><span key={i}>{p.label}</span>)}</div></div>;
}

export function ReferenceOverview({clients,items,onNavigate,onOpenLead,onOpenClient}) {
  const active=clients.filter(x=>x?.bot_state==='normal' && (x.sub_ends_at||x.trial_ends_at) && new Date(x.sub_ends_at||x.trial_ends_at).getTime()>Date.now()).length;
  const recent=[...items].sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0,4);
  const recentClients=[...clients].sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0)).slice(0,4);
  const weeks=useMemo(()=>volumeByWeek(clients,items,9),[clients,items]);
  const live = items.filter(x=>['qualified','pilot'].includes(x.status)).length;
  return <div className="ref-screen ref-overview-screen">
    <SectionHeading title="Огляд" subtitle="Клієнти BrokerAudit та робота з лідами SyncAI." actions={<button className="ref-outline-btn" onClick={()=>onNavigate('analytics')}><BarChart3 size={15}/>Аналітика<ArrowUpRight size={14}/></button>}/>
      <div className="ref-overview-side">
        <StatBox label="Клієнти BrokerAudit" value={n(clients.length)} icon={Users} change={`${n(active)} активних`} onClick={()=>onNavigate('clients')}/>
        <StatBox label="Заявки SyncAI" value={n(items.length)} icon={Sparkles} change={`${n(items.filter(x=>x.status==='new').length)} нових`} color="green" onClick={()=>onNavigate('syncai')}/>
        <section className="ref-panel ref-snapshot-card"><PanelTitle title="Активність" aside={<Activity size={16}/>}/><MiniBars values={weeks.map(x=>x.clients+x.leads)}/><div className="ref-snapshot-foot"><span>За останні 9 тижнів</span><span>{n(live)} в роботі</span></div></section>
      </div>
    <div className="ref-overview-top">
      <section className="ref-panel ref-featured-panel">
        <PanelTitle title="Динаміка за 12 тижнів" description="Нові реєстрації та звернення"/>
        <div className="ref-chart-legend"><span><i className="ref-legend-blue"/>Клієнти BrokerAudit</span><span><i className="ref-legend-green"/>Заявки SyncAI</span></div>
        <TrendArea clients={clients} items={items}/>
      </section>
    </div>
    <div className="ref-overview-lower">
      <section className="ref-panel ref-recent-panel"><PanelTitle title="Останні звернення" description="SyncAI · нові ліди та контакти" aside={<button className="ref-text-link" onClick={()=>onNavigate('syncai')}>Усі заявки <ArrowRight size={15}/></button>}/>
        {recent.length ? <div className="ref-list">{recent.map((lead,i)=><button key={`${lead.sourceTable}-${lead.id}`} className="ref-record" onClick={()=>onOpenLead(lead)}><RoundAvatar text={lead.name}/><span className="ref-record-main"><strong>{lead.name||lead.company||'Без імені'}</strong><small>{lead.company||lead.sourceLabel}</small></span><span className={`ref-record-status ref-record-status-${lead.status}`}>{labelFor(lead.status)}</span><span className="ref-date">{dateLabel(lead.createdAt)}</span><ArrowUpRight size={15}/></button>)}</div>:<p className="ref-empty">Заявок поки немає.</p>}
      </section>
      <section className="ref-panel ref-recent-panel"><PanelTitle title="Нові клієнти" description="BrokerAudit · останні реєстрації" aside={<button className="ref-text-link" onClick={()=>onNavigate('clients')}>Усі клієнти <ArrowRight size={15}/></button>}/>
        {recentClients.length ? <div className="ref-list">{recentClients.map(client=><button key={client.chat_id} className="ref-record" onClick={()=>onOpenClient(client)}><RoundAvatar text={client.first_name||client.email}/><span className="ref-record-main"><strong>{client.first_name||client.username||client.email||'Клієнт'}</strong><small>{client.email||'Без email'}</small></span><span className="ref-plan-tag">{planLabel(client)}</span><span className="ref-date">{dateLabel(client.created_at)}</span><ArrowUpRight size={15}/></button>)}</div>:<p className="ref-empty">Клієнтів поки немає.</p>}
      </section>
    </div>
  </div>;
}

const RANK={prospect:0,new:0,contacted:1,qualified:2,pilot:3,won:4,closed:-1,lost:-1,spam:-1};
const funnelSteps=[{name:'Усі контакти',detail:'Перший етап',color:'blue'}, {name:'Зв’язались',detail:'Комунікація',color:'blue'}, {name:'Кваліфіковано',detail:'Активні перемовини',color:'blue'}, {name:'Пілот',detail:'Тестування рішення',color:'mint'}, {name:'Клієнти',detail:'Успішна конверсія',color:'mint'}];
export function ReferenceFunnel({clients,items,onNavigate}) {
  const [source,setSource]=useState('all');
  const leads=items.filter(x=>source==='all'||x.sourceTable===source);
  const counts=funnelSteps.map((_,i)=>leads.filter(x=>(RANK[x.status]??0)>=i).length);
  const denominator=Math.max(1,counts[0]);
  const saved=[{key:'all',title:'Усі заявки',descr:'Усі джерела SyncAI'}, {key:'syncai_ai_diagnostic_leads',title:'AI-діагностика',descr:'Заявки діагностики'}, {key:'automation_leads',title:'Автоматизація',descr:'Запити на автоматизацію'}, {key:'leads',title:'Ручні контакти',descr:'Контакти та імпорт'}];
  return <div className="ref-screen ref-funnels-screen">
    <SectionHeading eyebrow="OPERATIONS / FUNNELS" title="Воронки" subtitle="Візуалізація прогресу на основі поточних статусів записів SyncAI." actions={<button className="ref-outline-btn" onClick={()=>onNavigate('syncai')}><Layers3 size={15}/>Переглянути заявки<ArrowRight size={14}/></button>}/>
    <div className="ref-funnels-layout">
      <aside className="ref-panel ref-saved-funnels"><PanelTitle overline="WORKSPACE" title="Збережені воронки"/><div className="ref-saved-list">{saved.map((s,i)=><button className={`ref-saved-item ${source===s.key?'active':''}`} onClick={()=>setSource(s.key)} key={s.key}><span className="ref-saved-icon"><GitBranch size={17}/></span><span><strong>{s.title}</strong><small>{s.descr}</small></span><ArrowRight size={15}/></button>)}</div><div className="ref-saved-bottom"><ShieldCheck size={16}/>Дані не змішуються з BrokerAudit</div></aside>
      <div className="ref-funnel-content ref-animated-source" key={source}>
        <section className="ref-panel ref-funnel-hero"><PanelTitle overline="CONVERSION PATH" title="Контакт → клієнт" description={`${n(leads.length)} записів · оцінка за поточним статусом, не історія переходів`} aside={<span className="ref-funnel-badge"><span className="ref-live-pip"/>Підключено</span>}/>
          <div className="ref-stage-titles">{funnelSteps.map((step,i)=><div key={step.name}><b>{i+1}. {step.name}</b><strong>{n(counts[i])}</strong><small>{i===0?'100%':`${Math.round(counts[i]/denominator*100)}% від усіх`}</small></div>)}</div>
          <div className="ref-funnel-bars">{funnelSteps.map((step,i)=><div className="ref-funnel-bar-wrap" key={step.name}><div className={`ref-funnel-bar ${step.color==='mint'?'ref-funnel-mint':''}`} style={{height:`${Math.max(6,counts[i]/denominator*100)}%`,animationDelay:`${i*95}ms`}}><span>{counts[i] ? `${Math.round(counts[i]/denominator*100)}%` : ''}</span></div></div>)}</div>
          <div className="ref-funnel-summary"><span>Загальна конверсія <strong>{Math.round(counts[4]/denominator*100)}%</strong></span><span>У роботі <strong>{n(counts[1]-counts[4])}</strong></span><span>Успішно <strong>{n(counts[4])}</strong></span></div>
        </section>
        <div className="ref-funnel-bottom"><section className="ref-panel ref-funnel-bottom-card"><PanelTitle title="Етапи воронки" description="Всі статуси та їхні поточні значення"/>{funnelSteps.map((s,i)=><div className="ref-row-progress" key={s.name}><div><span>{s.name}</span><strong>{n(counts[i])}</strong></div><div className="ref-progress-track"><i style={{width:`${counts[i]/denominator*100}%`}}/></div></div>)}</section><section className="ref-panel ref-funnel-bottom-card"><PanelTitle title="BrokerAudit" description="Окремий потік клієнтів"/><div className="ref-insight-number">{n(clients.length)}<small>зареєстрованих користувачів</small></div><button className="ref-text-link" onClick={()=>onNavigate('clients')}>Відкрити базу клієнтів <ArrowRight size={14}/></button></section></div>
      </div>
    </div>
  </div>;
}

const BOARDS=[
 {id:'draft',name:'Нові',desc:'Потрібен перший контакт',statuses:['prospect','new'],tone:'blue'},
 {id:'scheduled',name:'У контакті',desc:'Зв’язались',statuses:['contacted'],tone:'indigo'},
 {id:'live',name:'В роботі',desc:'Кваліфікація та пілот',statuses:['qualified','pilot'],tone:'green'},
 {id:'done',name:'Завершені',desc:'Клієнти та закриті',statuses:['won','closed','lost','spam'],tone:'violet'},
];
const TARGET_STATUS={draft:{leads:'prospect',syncai_ai_diagnostic_leads:'new',automation_leads:'new'},scheduled:{all:'contacted'},live:{leads:'qualified',syncai_ai_diagnostic_leads:'qualified',automation_leads:'pilot'},done:{leads:'won',syncai_ai_diagnostic_leads:'won',automation_leads:'closed'}};
function BoardCard({lead,onOpen,onDragStart,index=0,now}) {
  return <button type="button" className={`ref-board-card ${followUpDue(lead,now)?'crm-follow-up-board':''}`} style={{"--ref-item-delay": `${Math.min(index, 8)*42}ms`}} draggable onDragStart={e=>onDragStart(e,lead)} onClick={()=>onOpen(lead)}>
    <div className="ref-board-card-overline"><span className="ref-card-source">{lead.sourceTable==='leads'?'CONTACT':lead.sourceTable==='automation_leads'?'AUTOMATION':'AI DIAGNOSTIC'}</span><MoreHorizontal size={14}/></div>
    <strong>{lead.company||lead.name||'Контакт без назви'}</strong><p>{lead.mainProblem||lead.industry||lead.sourceLabel||'Контакт SyncAI'}</p>
    <FollowUpBadge lead={lead} now={now}/><div className="ref-board-card-footer"><RoundAvatar text={lead.name||lead.company}/><span className="ref-board-date"><Clock3 size={12}/>{dateLabel(lead.createdAt)}</span><span className={`ref-card-status ref-card-status-${lead.status}`}>{labelFor(lead.status)}</span></div>
  </button>;
}
export function ReferenceCampaigns({items,now,onOpenLead,onStatusChange,onNavigate,busyId}) {
  const [tab,setTab]=useState('board');
  const [dropped,setDropped]=useState(null);
  const [businessGroup,setBusinessGroup]=useState('all');
  const [visibleCounts,setVisibleCounts]=useState({});
  const [onlyFollowUps,setOnlyFollowUps]=useState(false);
  const businessGroups=useMemo(()=>companyGroupCounts(items),[items]);
  const displayedItems=useMemo(()=>businessGroup==='all' ? items : items.filter(lead=>lead.sourceTable==='leads' && companyGroupKey(lead)===businessGroup),[items,businessGroup]);
  const dueCount=displayedItems.filter(lead=>followUpDue(lead,now)).length;
  const boardItems=useMemo(()=>prioritizeFollowUps(onlyFollowUps?displayedItems.filter(lead=>followUpDue(lead,now)):displayedItems,now),[displayedItems,onlyFollowUps,now]);
  const active = displayedItems.filter(x=>['contacted','qualified','pilot'].includes(x.status)).length;
  const won=displayedItems.filter(x=>['won','closed'].includes(x.status)).length;
  const chart=useMemo(()=>volumeByWeek([],displayedItems,10),[displayedItems]);
  const dragStart=(e,lead)=>{e.dataTransfer.setData('text/plain',`${lead.sourceTable}|${lead.id}`); e.dataTransfer.effectAllowed='move';};
  const drop=(e,col)=>{e.preventDefault();setDropped(null);const value=e.dataTransfer.getData('text/plain');const sep=value.indexOf('|');if(sep<0)return;const table=value.slice(0,sep),id=value.slice(sep+1);const lead=displayedItems.find(x=>x.sourceTable===table&&String(x.id)===id);if(!lead)return;const target=(TARGET_STATUS[col.id]||{})[lead.sourceTable]||(TARGET_STATUS[col.id]||{}).all;if(target && lead.status!==target)onStatusChange(lead,target);};
  return <div className="ref-screen ref-campaign-screen">
    <SectionHeading eyebrow="OPERATIONS / CAMPAIGNS" title="Кампанії" subtitle={`${n(displayedItems.length)} контактів · швидка робота з етапами продажів`} actions={<button className="ref-outline-btn" onClick={()=>onNavigate('manual')}><Plus size={15}/>Додати контакт<ArrowRight size={14}/></button>}/>
    <div className="v4-campaign-toolbar" role="group" aria-label="Швидкий вибір напряму компаній">
      <span className="v4-campaign-toolbar-label"><ListFilter size={17}/> Напрями</span>
      <button type="button" aria-pressed={businessGroup==='all'} className={`v4-category-tab ${businessGroup==='all'?'is-selected':''}`} onClick={()=>{setBusinessGroup('all');setVisibleCounts({});}}>Усі <b>{items.length}</b></button>
      {businessGroups.map(group=><button type="button" key={group.key} aria-pressed={businessGroup===group.key} className={`v4-category-tab ${businessGroup===group.key?'is-selected':''}`} title={group.label} onClick={()=>{setBusinessGroup(group.key);setVisibleCounts({});}}>{group.short} <b>{group.count}</b></button>)}
    </div>
    <div className="crm-follow-up-filter"><button type="button" aria-pressed={onlyFollowUps} className={onlyFollowUps?'is-active':''} onClick={()=>{setOnlyFollowUps(v=>!v);setTab('board');setVisibleCounts({});}}><Clock3 size={17}/>Потрібен follow-up <b>{dueCount}</b></button><span>Нагадування першими у кожному етапі.</span></div>
    <div className="ref-campaign-tabline"><div className="ref-tab-switch"><button className={tab==='board'?'active':''} onClick={()=>setTab('board')}>Дошка</button><button className={tab==='results'?'active':''} onClick={()=>setTab('results')}>Результати</button></div><span className="ref-campaign-note"><span className="ref-live-pip"/>Дані з Supabase</span></div>
    <div className="ref-animated-tab" key={tab}>
    {tab==='board' ? <><div className="ref-kanban">{BOARDS.map(col=>{const records=boardItems.filter(x=>col.statuses.includes(x.status));const visible=visibleCounts[col.id]||6;return <section className={`ref-kanban-col ref-col-${col.tone} ${dropped===col.id?'ref-col-target':''}`} key={col.id} onDragOver={e=>{e.preventDefault();setDropped(col.id);}} onDragLeave={()=>setDropped(s=>s===col.id?null:s)} onDrop={e=>drop(e,col)}><header><span className="ref-board-bullet"/><strong>{col.name}</strong><span className="ref-col-count">{records.length}</span><MoreHorizontal size={16}/></header><small className="ref-col-desc">{col.desc}</small><div className="ref-col-cards">{records.slice(0,visible).map((lead,index)=><BoardCard now={now} key={`${lead.sourceTable}-${lead.id}`} lead={lead} onOpen={onOpenLead} onDragStart={dragStart} index={index}/>)}{records.length>visible && <button type="button" className="v4-show-more" onClick={()=>setVisibleCounts(current=>({...current,[col.id]:visible+10}))}>Показати ще {Math.min(10,records.length-visible)} <ChevronDown size={15}/></button>}{visible>6 && <button type="button" className="v4-collapse-cards" onClick={()=>setVisibleCounts(current=>({...current,[col.id]:6}))}>Згорнути список</button>}{records.length===0 && <div className="ref-board-empty">Перетягніть сюди картку</div>}</div></section>;})}</div><p className="ref-board-help"><MousePointer2 size={13}/>Перетягни картку в інший стовпчик, щоб змінити статус; клік відкриває повну картку. Зміни зберігаються у Supabase.</p></> : <div className="ref-results-layout"><section className="ref-panel ref-results-funnel"><PanelTitle overline="SALES PERFORMANCE" title="Шлях заявки" description="Кількість контактів за поточним етапом" aside={<span className="ref-small-tag"><span className="ref-live-pip"/> Live</span>}/><div className="ref-results-bars">{BOARDS.map((col,i)=>{const count=displayedItems.filter(x=>col.statuses.includes(x.status)).length;const max=Math.max(1,...BOARDS.map(x=>displayedItems.filter(y=>x.statuses.includes(y.status)).length));return <div className="ref-results-step" key={col.id}><div className="ref-results-step-top"><span>{i+1}. {col.name}</span><strong>{n(count)}</strong></div><div className="ref-results-slot"><div style={{height:`${Math.max(7,count/max*100)}%`,animationDelay:`${i*90}ms`}}/></div><small>{displayedItems.length?`${Math.round(count/displayedItems.length*100)}%`: '0%'} від загалу</small></div>})}</div></section><section className="ref-panel ref-results-summary"><PanelTitle title="Підсумок" description="Без умовного доходу чи демоданих"/><strong className="ref-results-big">{n(won)}</strong><p>Статуси won / closed</p><div className="ref-results-number-row"><span>У роботі</span><strong>{n(active)}</strong></div><div className="ref-results-number-row"><span>Усього заявок</span><strong>{n(displayedItems.length)}</strong></div><div className="ref-results-number-row"><span>Частка завершених</span><strong>{displayedItems.length?`${Math.round(won/displayedItems.length*100)}%`:'0%'}</strong></div></section><section className="ref-panel ref-weekly-trend"><PanelTitle title="Динаміка звернень" description="Нові записи за останні 10 тижнів"/><MiniBars values={chart.map(x=>x.leads)}/></section></div>}
    </div>
  </div>;
}

export function ReferenceCohorts({clients,items,onNavigate}) {
  const monthStarts=useMemo(()=>Array.from({length:9},(_,i)=>{const d=new Date();d.setDate(1);d.setHours(0,0,0,0);d.setMonth(d.getMonth()-(8-i));return d;}),[]);
  const rows=monthStarts.map(start=>{
    const end=new Date(start);end.setMonth(end.getMonth()+1);
    const group=clients.filter(c=>c.created_at&&new Date(c.created_at)>=start&&new Date(c.created_at)<end);
    const cells=Array.from({length:8},(_,i)=>{const count=group.filter(c=>{
      if(!c.last_sign_in_at)return false;
      const last=new Date(c.last_sign_in_at).getTime(); const created=new Date(c.created_at).getTime();
      return last>=created+i*weekMS&&last<created+(i+1)*weekMS;
    }).length;
    return {count, percent:group.length?count/group.length*100:0};});
    return {label:monthLabel(start),count:group.length,cells};
  });
  const totalLogged=clients.filter(c=>Boolean(c.last_sign_in_at)).length;
  const pct=clients.length?Math.round(totalLogged/clients.length*100):0;
  const recent=items.filter(x=>x.createdAt&&new Date(x.createdAt).getTime()>=Date.now()-30*86400000).length;
  return <div className="ref-screen ref-cohorts-screen">
    <SectionHeading eyebrow="OPERATIONS / COHORTS" title="Когорти" subtitle="Реєстрації та останні входи BrokerAudit за періодами." actions={<button className="ref-outline-btn" onClick={()=>onNavigate('clients')}><Users size={15}/>Клієнти<ArrowRight size={14}/></button>}/>
    <div className="ref-cohort-stats"><StatBox label="Усього клієнтів" value={n(clients.length)} icon={Users} change="BrokerAudit"/><StatBox label="Входили на сайт" value={n(totalLogged)} icon={Check} change="Є дата останнього входу" color="green"/><StatBox label="Частка з входом" value={`${pct}%`} icon={TrendingUp} change="Від усіх зареєстрованих"/><StatBox label="Заявки за 30 днів" value={n(recent)} icon={Sparkles} change="SyncAI" color="green"/></div>
    <section className="ref-panel ref-cohort-panel"><PanelTitle overline="USER ACTIVITY" title="Когортна матриця" description="Останній відомий вхід після реєстрації · тижні 1–8" aside={<span className="ref-small-tag">Дані Supabase Auth</span>}/>
      <div className="ref-heatmap-overflow"><div className="ref-heatmap"><div className="ref-heatmap-header"><span>Місяць</span><span>Клієнти</span>{Array.from({length:8},(_,i)=><span key={i}>Тиж. {i+1}</span>)}</div>
      {rows.map((row,i)=><div className="ref-heatmap-row" key={i}><strong>{row.label}</strong><span className="ref-heatmap-count">{n(row.count)}</span>{row.cells.map((cell,j)=><div className={`ref-heatmap-cell ${cell.percent<=0?'is-empty':''}`} key={j} style={{'--heat-alpha':(0.10+Math.min(1,cell.percent/100)*0.87).toFixed(3),'--stagger':`${(i*8+j)*10}ms`}} title={`${row.label}, тиждень ${j+1}: ${cell.count} останніх входів`}><span>{row.count?`${Math.round(cell.percent)}%`:'—'}</span></div>)}</div>)}</div></div>
      <div className="ref-heatmap-foot"><span>Показник враховує лише поле <code>last_sign_in_at</code>. Це не повна історія утримання користувачів.</span><div className="ref-heatmap-legend"><span>Менше</span>{[.08,.25,.45,.65,.9].map(x=><i style={{opacity:x}} key={x}/>)}<span>Більше</span></div></div>
    </section>
  </div>;
}
