# REEL UI EDITION

**Начните с [`VIDEO_REFERENCE_DESIGN.md`](VIDEO_REFERENCE_DESIGN.md).** Новый интерфейс выполнен в стиле предоставленного ролика: тёмная индиго-палитра, узкая левая навигация, анимированные карточки, воронка, канбан и когортная карта. Бизнес-логика и API сохранены. Для обновления требуется повторная сборка Docker-образа, изменения базы не нужны.

---

# Client Workspace 9 — CSV / ручні контакти / n8n

**Почни з `docs/prospect-import-v9.md`.** У Supabase потрібно виконати **лише** `supabase/migration_v9_prospect_fields.sql` (після резервної копії). Нових таблиць ця міграція не створює. Імпортований CSV відображатиметься у SyncAI → Ручні ліди.

> Увага: нижче залишається документація попереднього інтерфейсу v8. Старі SQL-міграції для окремого стартового шаблону не застосовувати до поточної бази.

---


## Version 8 — neon liquid glass CRM and client cards

- BrokerAudit customer list shows name, email, phone, registration date and a clear first-login/access status.
- Module and token-usage columns are removed from the customer list and dashboard.
- Phone and `last_sign_in_at` are loaded server-side from `auth.users` through `public.clients.site_user_id`.
- A yellow animated outline is shown only when a linked Supabase Auth user exists and `last_sign_in_at IS NULL`; new SyncAI leads with `status = new` are highlighted too. A customer without `site_user_id` is labelled as not linked; it is not incorrectly labelled as never opened.
- Demo seed records are disabled. If public Supabase URL or publishable key is missing, the app shows setup instructions instead of fake clients.
- BrokerAudit and SyncAI are loaded independently so a failure in one source does not hide data from the other.
- The top product switcher separates All, BrokerAudit, SyncAI and Analytics.

No database migration is required for this UI update. Existing tables are read through the protected server API.

# Client Workspace — Neon Blue Liquid Glass v8

Окремий продукт для операційного контролю клієнтів BrokerAudit та заявок SyncAI. Дані двох напрямів показуються в окремих розділах і не зливаються в одну сутність. Проєкт не створює паралельну таблицю клієнтів і не використовує окрему схему `companies / contacts / deals / tasks / invoices`.

## Що підключено

| Напрям | Джерело | Призначення |
| --- | --- | --- |
| BrokerAudit | `public.clients` | Клієнти, тарифи, підписки, модулі, токени та UKTZED-ліміти (лише читання) |
| SyncAI | `public.syncai_ai_diagnostic_leads` | Заявки з AI-діагностики (`lead_status`) |
| SyncAI | `public.automation_leads` | Заявки з форми автоматизації (`status`) |
| SyncAI | `public.leads` | Ручні ліди / компанії (`status`) |

Додатково використовується `public.user_roles` лише для серверної перевірки ролі `super_admin`. Таблиця `public.clients` доступна тільки для читання; зміна підписок, лімітів, балансів та модулів з цієї панелі не виконується.

**У цій версії немає SQL-міграції. Не запускайте старі `schema.sql` або `migration_v2_to_v3_client_pipeline.sql` зі стартового шаблону:** вони призначені для іншої CRM-схеми та створюють/очікують таблиці, яких немає у вашій виробничій базі.

## Можливості

- Deep blue neon Liquid Glass інтерфейс у компонуванні референсу: ліва навігація, великі KPI-картки, центральна таблиця, права інформаційна колонка та аналітика внизу.
- Збільшена типографіка та адаптивний вигляд для desktop/tablet/mobile.
- Окремий розділ BrokerAudit: список клієнтів із колонками email, телефон, дата реєстрації та статус першого входу/доступу. Картка клієнта — лише читання.
- Окремі розділи SyncAI: AI-діагностика, автоматизація та ручні ліди.
- Аналітика: динаміка нових клієнтів і заявок, розподіл тарифів, перші входи та джерела звернень.
- Пошук і фільтри клієнтів, статусів та пріоритетів заявок.
- Картки ліда та клієнта з вкладками, копіюванням контактів, відповідями та AI-діагностикою.
- Зміна статусу ліда безпосередньо в його оригінальній таблиці; `public.clients` не змінюється.
- Автоматичне оновлення даних кожні 10 секунд (polling лише коли вкладка активна), при поверненні у вкладку та ручне оновлення.
- Без підключення Supabase демодані не показуються: замість них відображається екран налаштування.

## Запуск локально

Потрібен Node.js 22 LTS або новіший.

### Windows PowerShell

```powershell
npm install
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run dev
```

### macOS / Linux

```bash
npm install
[ -f .env.local ] || cp .env.example .env.local
npm run dev
```

Відкрийте http://localhost:3000.

## Підключення до існуючого Supabase

Заповніть `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_SERVICE_ROLE_OR_SECRET_KEY
```

- `NEXT_PUBLIC_SUPABASE_URL` та `NEXT_PUBLIC_SUPABASE_ANON_KEY` використовуються для входу через Supabase Auth.
- `SUPABASE_SERVICE_ROLE_KEY` використовується **лише в серверному API**. Не додавайте до нього префікс `NEXT_PUBLIC_`, не вставляйте у frontend, GitHub або скриншоти.
- Увійти може користувач, для якого `public.user_roles` повертає `role = 'super_admin'`.
- API перевіряє Supabase access token, потім сервером перевіряє роль, і лише після цього читає клієнтів та заявки. Оновлення статусів доступне тільки для таблиць SyncAI; `clients` читається без змін.

Переконайтеся, що `public.user_roles` має колонки `user_id` та `role`, а у вашого адміністратора є роль `super_admin`. Якщо структура інша, спершу адаптуйте перевірку ролі у `src/lib/crm-server.js` — не вимикайте авторизацію.

Після зміни `.env.local` перезапустіть dev-сервер.

## Статуси

Статуси в UI відповідають чинним CHECK constraints. CRM не додає нові значення і не змінює обмеження таблиць.

| Таблиця | Дозволені значення |
| --- | --- |
| `syncai_ai_diagnostic_leads.lead_status` | `new`, `contacted`, `qualified`, `won`, `lost` |
| `automation_leads.status` | `new`, `contacted`, `qualified`, `pilot`, `closed`, `spam` |
| `leads.status` | `new`, `contacted`, `qualified`, `won`, `lost` (значення UI) |

У підписах інтерфейсу: `new` — «Новий», `contacted` — «Зв’язалися», `qualified` — «Спілкуємось», `won` — «Клієнт», `lost` — «Втрачено». `qualification` (`hot / warm / cold`) — окрема оцінка якості ліда, а не статус продажу.

## Синхронізація

На момент аудиту три таблиці лідів не були додані до `supabase_realtime`, тому CRM використовує серверне перечитування кожні 10 секунд, поки вкладка активна, а також при поверненні у вкладку та через кнопку «Оновити». Це не потребує зміни publication або RLS.

## Безпека та межі версії

- Браузер не читає таблиці лідів напряму.
- Сервер перевіряє access token і роль `super_admin` перед кожним запитом.
- Service Role key залишається тільки на сервері.
- CRM не створює, не видаляє та не переносить ліди; наразі доступні читання і зміна статусу.
- `syncai_submit_diagnostic_lead` не змінюється. Його перевірка consent, завершеної сесії, захист від дублювання та створення notification залишаються як є.
- Зміна статусу в CRM оновлює лише `lead_status` у `syncai_ai_diagnostic_leads` і `updated_at`; таблиця сесій та notification queue не зачіпаються.
- Для великих обсягів даних перед production потрібні серверна пагінація, журнал CRM-дій і окреме тестування ролей.

## Структура

| Файл | Призначення |
| --- | --- |
| `src/components/CRMApp.jsx` | Client Workspace UI, аналітика, фільтри, картки клієнта та ліда |
| `src/app/api/crm/clients/route.js` | Захищене read-only читання `public.clients` |
| `src/app/api/crm/leads/route.js` | Захищене читання та оновлення статусів SyncAI |
| `src/lib/crm-server.js` | Перевірка JWT, ролі `super_admin`, нормалізація записів |
| `src/lib/supabase.js` | Публічний клієнт Supabase Auth |
| `src/app/globals.css` | Blue Liquid Glass тема, desktop/tablet/mobile адаптація |

Перед публікацією перевірте `npm run build`, доступ адміністратора, відмову для звичайного користувача та оновлення статусу на тестовому записі.


## Version 8 UI updates

- Dark navy / electric-blue liquid glass theme based on the supplied visual reference.
- Real Client Workspace monogram logo is stored at `public/client-workspace-mark.png`; wordmark is rendered as live text.
- Product switcher: All, BrokerAudit, SyncAI, Analytics.
- BrokerAudit table columns are Client, Email, Phone, Registration, Status; no modules or usage columns.
- New/unopened BrokerAudit users and `new` SyncAI leads have a yellow animated highlight. A BrokerAudit account is marked unopened only when its linked Auth user is confirmed and `last_sign_in_at` is empty.
- Lead cards have tabs for Overview, AI diagnosis, Answers, and History. The history view does not invent a status audit log; it shows only timestamps present in the source record.
- Client cards have tabs for Overview, Access, and Activity. Email and phone can be copied.
- Dashboard analytics use actual Supabase records: registrations/leads line chart, lead-source donut, BrokerAudit access-status bars, and factual key counts. No percentage-growth claim is fabricated.
- Auto-refresh is every 10 seconds while the browser tab is visible. This is polling, not Supabase Realtime; no publication or SQL change is required.

## Version 9 — імпорт CSV, ручне додавання, автоматичний API

Відкрий `docs/prospect-import-v9.md`. Потрібна **одна** безпечна SQL-міграція `supabase/migration_v9_prospect_fields.sql`, яка розширює наявну таблицю `public.leads` без створення дубльованих таблиць. Після міграції доступні кнопки **Імпорт CSV** та **Додати контакт** у розділі **SyncAI → Ручні ліди**. Автоматичний імпорт із n8n працює через окремий серверний endpoint і секрет `CRM_IMPORT_API_KEY`. Не виконувати старі `schema.sql` та `migration_v2_to_v3_client_pipeline.sql`.


## Reel UI — updated motion finish

See [`REEL_V2_CHANGES.md`](REEL_V2_CHANGES.md) for the full set of animated screens, new dark styles, and deployment verification notes. The Reel v2 completion is in `src/app/motion-finish.css`, `src/components/MotionPresence.jsx` and updated UI components.
