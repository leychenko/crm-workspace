-- CRM Business Starter v3.0 (українські статуси) | Виконайте в SQL Editor нового проєкту Supabase.
-- Базова ізоляція організацій та RLS за ролями. Для раніше розгорнутої v1 виконайте міграцію migration_v1_to_uk.sql.
-- Перед реальним запуском потрібні тестування безпеки, резервні копії та перевірка політик.

create extension if not exists pgcrypto;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 150),
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','manager','member','viewer')) default 'member',
  display_name text,
  department text,
  created_at timestamptz not null default now(),
  primary key(workspace_id,user_id)
);
create index if not exists workspace_members_user_idx on public.workspace_members(user_id);

-- SECURITY DEFINER helper bypasses recursive RLS on workspace_members.
create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id = p_workspace_id and wm.user_id = auth.uid()
  );
$$;
create or replace function public.can_write_workspace(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id=p_workspace_id and wm.user_id=auth.uid()
      and wm.role in ('admin','manager','member')
  );
$$;
create or replace function public.is_workspace_admin(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.workspace_members wm
    where wm.workspace_id=p_workspace_id and wm.user_id=auth.uid() and wm.role='admin'
  );
$$;
revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.can_write_workspace(uuid) from public;
revoke all on function public.is_workspace_admin(uuid) from public;
grant execute on function public.is_workspace_member(uuid), public.can_write_workspace(uuid),public.is_workspace_admin(uuid) to authenticated;

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

drop policy if exists workspaces_read on public.workspaces;
create policy workspaces_read on public.workspaces for select to authenticated
using (public.is_workspace_member(id));
drop policy if exists workspaces_admin_update on public.workspaces;
create policy workspaces_admin_update on public.workspaces for update to authenticated
using (public.is_workspace_admin(id)) with check (public.is_workspace_admin(id));

drop policy if exists members_read on public.workspace_members;
create policy members_read on public.workspace_members for select to authenticated
using (public.is_workspace_member(workspace_id));
-- Member mutations are intentionally performed by carefully validated RPCs only.

create or replace function public.create_workspace(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare wid uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if length(trim(coalesce(p_name,''))) not between 2 and 150 then
    raise exception 'Invalid company name';
  end if;
  insert into public.workspaces(name) values (trim(p_name)) returning id into wid;
  insert into public.workspace_members(workspace_id,user_id,role,display_name)
  values(wid,auth.uid(),'admin',coalesce((select email from auth.users where id=auth.uid()),'Admin'));
  return wid;
end;
$$;
revoke all on function public.create_workspace(text) from public;
grant execute on function public.create_workspace(text) to authenticated;

-- Add existing registered user. An admin cannot grant admin through this RPC.
create or replace function public.add_existing_member(p_workspace_id uuid,p_email text,p_role text default 'member')
returns uuid language plpgsql security definer set search_path = '' as $$
declare target_uid uuid;
begin
  if not public.is_workspace_admin(p_workspace_id) then raise exception 'Admin role required'; end if;
  if p_role not in ('manager','member','viewer') then raise exception 'Invalid role'; end if;
  select id into target_uid from auth.users where lower(email)=lower(trim(p_email)) limit 1;
  if target_uid is null then raise exception 'User must register before being added'; end if;
  insert into public.workspace_members(workspace_id,user_id,role,display_name)
  values(p_workspace_id,target_uid,p_role,trim(p_email))
  on conflict (workspace_id,user_id) do nothing;
  return target_uid;
end;
$$;
revoke all on function public.add_existing_member(uuid,text,text) from public;
grant execute on function public.add_existing_member(uuid,text,text) to authenticated;

create table if not exists public.companies (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(length(trim(name))>0),
 industry text,
 city text,
 email text,
 phone text,
 status text not null default 'Потенційна'
  check(status in ('Активна','Потенційна','Неактивна')),
 client_status text not null default 'Новий'
  check(client_status in ('Новий','Зв’язалися','Спілкуємось','Переговори','Клієнт','Неактивний')),
 value numeric(15,2) not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.contacts (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 company_id uuid references public.companies(id) on delete set null,
 name text not null,
 title text,
 email text,
 phone text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.deals (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 company_id uuid references public.companies(id) on delete set null,
 title text not null,
 stage text not null default 'Нова' check(stage in ('Нова','Переговори','Пропозиція','Узгодження','Успішно')),
 value numeric(15,2) not null default 0 check(value>=0),
 close_date date,
 assigned_to uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.tasks (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 company_id uuid references public.companies(id) on delete set null,
 title text not null,
 priority text not null default 'Середній' check(priority in ('Низький','Середній','Високий')),
 status text not null default 'До виконання' check(status in ('До виконання','У роботі','Виконано')),
 due_date date,
 assigned_to uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.invoices (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 company_id uuid references public.companies(id) on delete set null,
 invoice_no text not null,
 amount numeric(15,2) not null default 0 check(amount>=0),
 paid_amount numeric(15,2) not null default 0 check(paid_amount>=0),
 due_date date,
 status text not null default 'Очікує оплати' check(status in ('Очікує оплати','Частково оплачено','Оплачено')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(workspace_id,invoice_no)
);
create table if not exists public.activity_logs (
 id bigint generated always as identity primary key,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 entity_type text not null,
 entity_id uuid,
 action text not null,
 performed_by uuid,
 created_at timestamptz not null default now()
);

-- Isolation: prevent referencing a company from another workspace.
create or replace function public.validate_company_workspace()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.company_id is not null and not exists (
    select 1 from public.companies c where c.id=new.company_id and c.workspace_id=new.workspace_id
  ) then raise exception 'Company belongs to another workspace'; end if;
  return new;
end;
$$;
do $$ declare t text; begin
  foreach t in array array['contacts','deals','tasks','invoices'] loop
    execute format('drop trigger if exists ensure_company_workspace on public.%I',t);
    execute format('create trigger ensure_company_workspace before insert or update on public.%I for each row execute function public.validate_company_workspace()',t);
  end loop;
end $$;

create or replace function public.stamp_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at=now();return new;end;
$$;
do $$ declare t text; begin
  foreach t in array array['companies','contacts','deals','tasks','invoices'] loop
    execute format('drop trigger if exists set_updated_at on public.%I',t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.stamp_updated_at()',t);
  end loop;
end $$;

-- Invoice payment status is calculated from numeric amounts, not trusted client strings.
create or replace function public.normalize_invoice_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.paid_amount < 0 or new.amount < 0 or new.paid_amount > new.amount then
    raise exception 'Invalid invoice amount or paid amount';
  end if;
  if new.amount > 0 and new.paid_amount >= new.amount then new.status='Оплачено';
  elsif new.paid_amount > 0 then new.status='Частково оплачено';
  else new.status='Очікує оплати'; end if;
  return new;
end;
$$;
drop trigger if exists normalize_invoice on public.invoices;
create trigger normalize_invoice before insert or update on public.invoices
for each row execute function public.normalize_invoice_status();

-- Record lightweight server-side audit (no PII copied into logs).
create or replace function public.write_crm_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare payload record;
begin
 if tg_op='DELETE' then payload:=old; else payload:=new; end if;
 insert into public.activity_logs(workspace_id,entity_type,entity_id,action,performed_by)
 values(payload.workspace_id,tg_table_name,payload.id,lower(tg_op),auth.uid());
 if tg_op='DELETE' then return old; else return new; end if;
end;
$$;
do $$ declare t text; begin
  foreach t in array array['companies','contacts','deals','tasks','invoices'] loop
    execute format('drop trigger if exists record_audit on public.%I',t);
    execute format('create trigger record_audit after insert or update or delete on public.%I for each row execute function public.write_crm_audit()',t);
  end loop;
end $$;

-- Supabase RLS for each business table.
do $$ declare t text; begin
  foreach t in array array['companies','contacts','deals','tasks','invoices'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('drop policy if exists tenant_read on public.%I',t);
    execute format('drop policy if exists tenant_insert on public.%I',t);
    execute format('drop policy if exists tenant_update on public.%I',t);
    execute format('drop policy if exists tenant_delete on public.%I',t);
    execute format('create policy tenant_read on public.%I for select to authenticated using (public.is_workspace_member(workspace_id))',t);
    execute format('create policy tenant_insert on public.%I for insert to authenticated with check (public.can_write_workspace(workspace_id))',t);
    execute format('create policy tenant_update on public.%I for update to authenticated using (public.can_write_workspace(workspace_id)) with check (public.can_write_workspace(workspace_id))',t);
    execute format('create policy tenant_delete on public.%I for delete to authenticated using (public.can_write_workspace(workspace_id))',t);
    execute format('create index if not exists %I on public.%I(workspace_id,created_at desc)',t||'_workspace_created_idx',t);
  end loop;
end $$;

alter table public.activity_logs enable row level security;
drop policy if exists activity_read on public.activity_logs;
create policy activity_read on public.activity_logs for select to authenticated
using(public.is_workspace_member(workspace_id));
create index if not exists activity_logs_workspace_created_idx on public.activity_logs(workspace_id,created_at desc);
create index if not exists companies_workspace_client_status_idx on public.companies(workspace_id,client_status);

-- Least privilege: ensure anon cannot directly manipulate data.
revoke all on public.workspaces,public.workspace_members,public.companies,public.contacts,public.deals,public.tasks,public.invoices,public.activity_logs from anon;
grant select,update on public.workspaces to authenticated;
grant select on public.workspace_members to authenticated;
grant select,insert,update,delete on public.companies,public.contacts,public.deals,public.tasks,public.invoices to authenticated;
grant select on public.activity_logs to authenticated;
grant usage on schema public to authenticated;


-- Realtime sync for the CRM workspace. Changes are still protected by RLS.
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['companies','contacts','deals','tasks','invoices','activity_logs'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',t);
      END IF;
    END LOOP;
  END IF;
END $$;
