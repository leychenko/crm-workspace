-- CRM Business Starter v1 -> v2: локалізація статусів українською мовою.
-- ТІЛЬКИ для бази, де ВЖЕ виконаний schema.sql попередньої версії.
-- Перед запуском зробіть резервну копію й зупиніть записи зі старого застосунку.
-- Не виконуйте після свіжої інсталяції v2, там уже українські статуси.
BEGIN;

ALTER TABLE public.companies DROP CONSTRAINT IF EXISTS companies_status_check;
ALTER TABLE public.deals DROP CONSTRAINT IF EXISTS deals_stage_check;
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_priority_check;
ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS invoices_status_check;
DROP TRIGGER IF EXISTS normalize_invoice ON public.invoices;

UPDATE public.companies SET status=CASE status
  WHEN 'Активен' THEN 'Активна'
  WHEN 'Потенциальный' THEN 'Потенційна'
  WHEN 'Неактивен' THEN 'Неактивна'
  ELSE status END;
UPDATE public.deals SET stage=CASE stage
  WHEN 'Новый' THEN 'Нова'
  WHEN 'Переговоры' THEN 'Переговори'
  WHEN 'Предложение' THEN 'Пропозиція'
  WHEN 'Согласование' THEN 'Узгодження'
  WHEN 'Успешно' THEN 'Успішно'
  ELSE stage END;
UPDATE public.tasks SET
  priority=CASE priority
    WHEN 'Низкий' THEN 'Низький'
    WHEN 'Средний' THEN 'Середній'
    WHEN 'Высокий' THEN 'Високий'
    ELSE priority END,
  status=CASE status
    WHEN 'К выполнению' THEN 'До виконання'
    WHEN 'В работе' THEN 'У роботі'
    WHEN 'Готово' THEN 'Виконано'
    ELSE status END;
UPDATE public.invoices SET status=CASE status
  WHEN 'Ожидает' THEN 'Очікує оплати'
  WHEN 'Частично' THEN 'Частково оплачено'
  WHEN 'Оплачен' THEN 'Оплачено'
  ELSE status END;

ALTER TABLE public.companies ALTER COLUMN status SET DEFAULT 'Потенційна';
ALTER TABLE public.deals ALTER COLUMN stage SET DEFAULT 'Нова';
ALTER TABLE public.tasks ALTER COLUMN priority SET DEFAULT 'Середній';
ALTER TABLE public.tasks ALTER COLUMN status SET DEFAULT 'До виконання';
ALTER TABLE public.invoices ALTER COLUMN status SET DEFAULT 'Очікує оплати';

ALTER TABLE public.companies ADD CONSTRAINT companies_status_check
  CHECK (status IN ('Активна','Потенційна','Неактивна'));
ALTER TABLE public.deals ADD CONSTRAINT deals_stage_check
  CHECK (stage IN ('Нова','Переговори','Пропозиція','Узгодження','Успішно'));
ALTER TABLE public.tasks ADD CONSTRAINT tasks_priority_check
  CHECK (priority IN ('Низький','Середній','Високий'));
ALTER TABLE public.tasks ADD CONSTRAINT tasks_status_check
  CHECK (status IN ('До виконання','У роботі','Виконано'));
ALTER TABLE public.invoices ADD CONSTRAINT invoices_status_check
  CHECK (status IN ('Очікує оплати','Частково оплачено','Оплачено'));

CREATE OR REPLACE FUNCTION public.normalize_invoice_status()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF new.paid_amount < 0 OR new.amount < 0 OR new.paid_amount > new.amount THEN
    RAISE EXCEPTION 'Invalid invoice amount or paid amount';
  END IF;
  IF new.amount > 0 AND new.paid_amount >= new.amount THEN new.status='Оплачено';
  ELSIF new.paid_amount > 0 THEN new.status='Частково оплачено';
  ELSE new.status='Очікує оплати'; END IF;
  RETURN new;
END;
$$;
CREATE TRIGGER normalize_invoice BEFORE INSERT OR UPDATE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.normalize_invoice_status();
COMMIT;
