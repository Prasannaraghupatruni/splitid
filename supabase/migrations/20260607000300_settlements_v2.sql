-- 1. Recreate settlements table with V2 schema (payer_id, receiver_id, status, settled_at)
drop table if exists public.settlements cascade;

create table public.settlements (
  id uuid default gen_random_uuid() primary key,
  group_id uuid references public.groups(id) on delete cascade not null,
  payer_id uuid references public.profiles(id) on delete cascade not null,
  receiver_id uuid references public.profiles(id) on delete cascade not null,
  amount numeric(12,2) not null check (amount > 0),
  status text not null check (status in ('pending', 'completed')) default 'completed',
  method text not null check (method in ('cash', 'upi', 'bank_transfer')),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  settled_at timestamp with time zone
);

-- 2. Add performance indexes for foreign keys to optimize joins and queries
create index if not exists idx_group_members_group_id on public.group_members(group_id);
create index if not exists idx_group_members_user_id on public.group_members(user_id);

create index if not exists idx_expenses_group_id on public.expenses(group_id);
create index if not exists idx_expenses_paid_by on public.expenses(paid_by);

create index if not exists idx_expense_splits_expense_id on public.expense_splits(expense_id);
create index if not exists idx_expense_splits_user_id on public.expense_splits(user_id);

create index if not exists idx_settlements_group_id on public.settlements(group_id);
create index if not exists idx_settlements_payer_id on public.settlements(payer_id);
create index if not exists idx_settlements_receiver_id on public.settlements(receiver_id);


-- 3. Enable RLS on settlements
alter table public.settlements enable row level security;

-- 4. Set settlements policies
-- Members and group creators can view settlement history
create policy "Select settlements policy" on public.settlements
  for select using (
    public.check_membership(group_id)
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

-- Authenticated users can create settlements where they are the payer
create policy "Insert settlements policy" on public.settlements
  for insert with check (
    auth.uid() = payer_id
    and (
      public.check_membership(group_id)
      or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
    )
  );

-- Receiver, payer, or group creator can update settlement status (e.g. approve pending)
create policy "Update settlements policy" on public.settlements
  for update using (
    auth.uid() = receiver_id
    or auth.uid() = payer_id
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

-- Group creator or payer can delete a settlement
create policy "Delete settlements policy" on public.settlements
  for delete using (
    auth.uid() = payer_id
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );
