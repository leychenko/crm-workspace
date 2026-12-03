-- CRM Business v2 -> v3: клиентские статусы + Supabase Realtime.
-- Выполните один раз в Supabase SQL Editor для уже существующей базы v2.
-- Перед запуском сделайте резервную копию базы.
BEGIN;

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS client_status text;

-- Preserve the meaning of existing company statuses when introducing the client pipeline.
UPDATE public.companies
SET client_status = CASE status
  WHEN 'Активна' THEN 'Клієнт'
  WHEN 'Потенційна' THEN 'Новий'
  WHEN 'Неактивна' THEN 'Неактивний'
  ELSE 'Новий'
END
WHERE client_status IS NULL OR btrim(client_status) = '';

ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_client_status_check;
ALTER TABLE public.companies
  ADD CONSTRAINT companies_client_status_check
  CHECK (client_status IN ('Новий','Зв’язалися','Спілкуємось','Переговори','Клієнт','Неактивний'));
ALTER TABLE public.companies ALTER COLUMN client_status SET DEFAULT 'Новий';
ALTER TABLE public.companies ALTER COLUMN client_status SET NOT NULL;
CREATE INDEX IF NOT EXISTS companies_workspace_client_status_idx
  ON public.companies(workspace_id,client_status);

-- Enable database change events for the tables displayed by the CRM.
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

COMMIT;
