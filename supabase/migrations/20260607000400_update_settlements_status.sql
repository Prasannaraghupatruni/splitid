-- Alter settlements table check constraint to support 'pending_approval', 'completed', and 'rejected'
alter table public.settlements drop constraint if exists settlements_status_check;
alter table public.settlements add constraint settlements_status_check check (status in ('pending', 'completed', 'pending_approval', 'rejected'));
