export const demoWorkspace = { id: 'demo-workspace', name: 'Northstar Group', plan: 'Business' };
export const demoMembers = [
  { user_id: 'user-1', display_name: 'Олександр Волков', email: 'alex@northstar.demo', role: 'admin', department: 'Керівництво' },
  { user_id: 'user-2', display_name: 'Марія Бондар', email: 'maria@northstar.demo', role: 'manager', department: 'Продажі' },
  { user_id: 'user-3', display_name: 'Дмитро Романюк', email: 'dmitry@northstar.demo', role: 'member', department: 'Робота з клієнтами' },
  { user_id: 'user-4', display_name: 'Ольга Коваленко', email: 'olga@northstar.demo', role: 'member', department: 'Фінанси' },
];

const companiesDef = [
  ['Nova Logistics','Логістика','Київ','Активна',245000],
  ['Vektor Industrial','Виробництво','Львів','Активна',189000],
  ['Astra Development','Нерухомість','Дніпро','Активна',320000],
  ['Proxima Retail','Роздрібна торгівля','Одеса','Потенційна',92000],
  ['Atlas Tech','IT та послуги','Київ','Активна',146000],
  ['Greenfield Agro','Агробізнес','Вінниця','Активна',280000],
  ['Orion Medical','Медицина','Харків','Потенційна',125000],
  ['Meridian Trade','Імпорт/експорт','Чернівці','Активна',175000],
  ['Delta Energy','Енергетика','Київ','Активна',208000],
  ['Prime Systems','IT та послуги','Луцьк','Потенційна',71000],
  ['Westport Service','Послуги','Одеса','Активна',87000],
  ['Cityline Projects','Будівництво','Полтава','Активна',191000],
];
const stages = ['Нова','Переговори','Пропозиція','Узгодження','Успішно'];
const clientStages = ['Клієнт','Клієнт','Клієнт','Новий','Клієнт','Клієнт','Спілкуємось','Переговори','Клієнт','Новий','Зв’язалися','Клієнт'];
const taskNames = [
  'Узгодити комерційну пропозицію', 'Оновити договір на обслуговування',
  'Зв’язатися з новим клієнтом', 'Підготувати специфікацію',
  'Перевірити оплату за рахунком', 'Призначити зустріч із партнером',
  'Уточнити строки постачання', 'Надіслати документи на підпис',
  'Узгодити умови співпраці', 'Підготувати звіт для керівництва',
];
function dateOffset(days) {
  const d = new Date(); d.setDate(d.getDate() + days);
  return d.toISOString().slice(0,10);
}
function backMonth(months) {
  const d = new Date(); d.setMonth(d.getMonth() - months); return d.toISOString();
}
export function buildDemo() {
  const companies = companiesDef.map(([name,industry,city,status,value],i) => ({
    id:`co-${i+1}`, workspace_id:demoWorkspace.id, name, industry, city, status, client_status:clientStages[i]||'Новий',
    value, email:`office@${name.toLowerCase().replace(/[^a-z]+/g,'')}.demo`,
    phone:`+380 44 20${String(i+11).padStart(2,'0')} ${String(10+i).padStart(2,'0')} 00`,
    created_at:backMonth((i*3)%6),
  }));
  const contacts = companies.map((c,i) => ({
    id:`ct-${i+1}`, workspace_id:demoWorkspace.id, company_id:c.id,
    name:['Анна Петренко','Ігор Мельник','Юлія Савченко','Віталій Кравець','Наталія Іванова','Олександр Гринь'][i%6],
    title:['Керівник закупівель','Комерційний директор','Фінансовий менеджер'][i%3],
    email:`contact${i+1}@example.com`,phone:`+380 67 55${String(i+11).padStart(2,'0')} 000`, created_at:backMonth(i%6),
  }));
  const deals = Array.from({length:18},(_,i) => ({
    id:`dl-${i+1}`, workspace_id:demoWorkspace.id, company_id:companies[i%companies.length].id,
    title:['Річний контракт','Нове постачання','Розширення співпраці','Сервісний пакет'][i%4],
    stage:stages[i%stages.length], value:18000 + (i*7400)%125000,
    close_date:dateOffset(3+i*2), assigned_to:demoMembers[i%4].user_id,
    created_at:backMonth(i%6),
  }));
  const tasks = Array.from({length:17},(_,i) => ({
    id:`tk-${i+1}`,workspace_id:demoWorkspace.id, company_id:companies[i%companies.length].id,
    title:taskNames[i%taskNames.length],priority:['Високий','Середній','Низький'][i%3],
    status:['До виконання','У роботі','Виконано'][i%3],
    due_date:dateOffset((i%7)-2), assigned_to:demoMembers[i%4].user_id,
    created_at:backMonth(i%3),
  }));
  const invoices = Array.from({length:15},(_,i) => {
    const amount=12000+(i*5100)%79000;
    const paid_amount=i%4===0?amount:i%5===0?Math.round(amount/2):0;
    return {id:`in-${i+1}`,workspace_id:demoWorkspace.id,company_id:companies[i%companies.length].id,
      invoice_no:`INV-2026-${String(i+101).padStart(4,'0')}`,amount,paid_amount,
      due_date:dateOffset((i%10)-4),status:paid_amount>=amount?'Оплачено':paid_amount>0?'Частково оплачено':'Очікує оплати',
      created_at:backMonth(i%6)};
  });
  const activities = [
    {id:'ac-1',description:'Марія оновила етап угоди з Atlas Tech',kind:'deal',created_at:new Date(Date.now()-1000*60*18).toISOString()},
    {id:'ac-2',description:'Додано рахунок для Nova Logistics',kind:'invoice',created_at:new Date(Date.now()-1000*60*68).toISOString()},
    {id:'ac-3',description:'Дмитро завершив завдання',kind:'task',created_at:new Date(Date.now()-1000*60*120).toISOString()},
    {id:'ac-4',description:'Новий контакт у Meridian Trade',kind:'contact',created_at:new Date(Date.now()-1000*60*230).toISOString()},
  ];
  return {companies,contacts,deals,tasks,invoices,activities,members:demoMembers};
}
export const demoStoreKey='crm_business_demo_v1'; // Спільний ключ зі старою версією: зберігаємо дані користувача під час оновлення.
export function loadDemo() {
  if (typeof window==='undefined') return buildDemo();
  try {
    const raw=localStorage.getItem(demoStoreKey);
    if(raw){
      const stored={...buildDemo(),...JSON.parse(raw)};
      const replacements={
        'Активен':'Активна','Потенциальный':'Потенційна','Неактивен':'Неактивна',
        'Новый':'Нова','Переговоры':'Переговори','Предложение':'Пропозиція','Согласование':'Узгодження','Успешно':'Успішно',
        'К выполнению':'До виконання','В работе':'У роботі','Готово':'Виконано',
        'Высокий':'Високий','Средний':'Середній','Низкий':'Низький',
        'Ожидает':'Очікує оплати','Частично':'Частково оплачено','Оплачен':'Оплачено'
      };
      for(const table of ['companies','deals','tasks','invoices']) {
        stored[table]=(stored[table]||[]).map(row=>{
          const updated={...row};
          for(const key of ['status','stage','priority'])if(typeof updated[key]==='string')updated[key]=replacements[updated[key]]||updated[key];
          if(table==='companies'&&!updated.client_status)updated.client_status=({'Активна':'Клієнт','Потенційна':'Новий','Неактивна':'Неактивний'}[updated.status]||'Новий');
          return updated;
        });
      }
      return stored;
    }
  } catch {}
  return buildDemo();
}
export function saveDemo(data) {
  if(typeof window!=='undefined') localStorage.setItem(demoStoreKey,JSON.stringify(data));
}
