-- Drop old policies to avoid conflicts
drop policy if exists "Members can view groups" on public.groups;
drop policy if exists "Authenticated users can create groups" on public.groups;
drop policy if exists "Members can update groups" on public.groups;

drop policy if exists "Members can view memberships" on public.group_members;
drop policy if exists "Users can join or add members" on public.group_members;
drop policy if exists "Members can delete memberships" on public.group_members;

drop policy if exists "Members can view expenses" on public.expenses;
drop policy if exists "Members can insert expenses" on public.expenses;
drop policy if exists "Members can update expenses" on public.expenses;
drop policy if exists "Members can delete expenses" on public.expenses;

drop policy if exists "Members can view splits" on public.expense_splits;
drop policy if exists "Members can insert splits" on public.expense_splits;
drop policy if exists "Members can update splits" on public.expense_splits;
drop policy if exists "Members can delete splits" on public.expense_splits;

drop policy if exists "Members can view settlements" on public.settlements;
drop policy if exists "Members can insert settlements" on public.settlements;
drop policy if exists "Members can update settlements" on public.settlements;
drop policy if exists "Members can delete settlements" on public.settlements;


-- 1. Groups Table Policies
-- Allow select if member OR creator (resolves the select-after-insert violation on create)
create policy "Select groups policy" on public.groups
  for select using (
    public.check_membership(id) or created_by = auth.uid()
  );

create policy "Insert groups policy" on public.groups
  for insert with check (
    auth.role() = 'authenticated'
  );

create policy "Update groups policy" on public.groups
  for update using (
    public.check_membership(id) or created_by = auth.uid()
  );

create policy "Delete groups policy" on public.groups
  for delete using (
    created_by = auth.uid()
  );


-- 2. Group Members Table Policies
-- Allow select if member OR creator of the group
create policy "Select memberships policy" on public.group_members
  for select using (
    auth.uid() = user_id 
    or public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

-- Allow insert if adding oneself OR adding others when member/creator (resolves batch insert block)
create policy "Insert memberships policy" on public.group_members
  for insert with check (
    auth.uid() = user_id 
    or public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

create policy "Delete memberships policy" on public.group_members
  for delete using (
    auth.uid() = user_id 
    or public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );


-- 3. Expenses Table Policies
create policy "Select expenses policy" on public.expenses
  for select using (
    public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

create policy "Insert expenses policy" on public.expenses
  for insert with check (
    public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

create policy "Update expenses policy" on public.expenses
  for update using (
    public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

create policy "Delete expenses policy" on public.expenses
  for delete using (
    public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );


-- 4. Expense Splits Table Policies
create policy "Select splits policy" on public.expense_splits
  for select using (
    exists (
      select 1 from public.expenses
      where public.expenses.id = expense_id
      and (
        public.check_membership(public.expenses.group_id) 
        or exists (select 1 from public.groups where id = public.expenses.group_id and created_by = auth.uid())
      )
    )
  );

create policy "Insert splits policy" on public.expense_splits
  for insert with check (
    exists (
      select 1 from public.expenses
      where public.expenses.id = expense_id
      and (
        public.check_membership(public.expenses.group_id) 
        or exists (select 1 from public.groups where id = public.expenses.group_id and created_by = auth.uid())
      )
    )
  );

create policy "Update splits policy" on public.expense_splits
  for update using (
    exists (
      select 1 from public.expenses
      where public.expenses.id = expense_id
      and (
        public.check_membership(public.expenses.group_id) 
        or exists (select 1 from public.groups where id = public.expenses.group_id and created_by = auth.uid())
      )
    )
  );

create policy "Delete splits policy" on public.expense_splits
  for delete using (
    exists (
      select 1 from public.expenses
      where public.expenses.id = expense_id
      and (
        public.check_membership(public.expenses.group_id) 
        or exists (select 1 from public.groups where id = public.expenses.group_id and created_by = auth.uid())
      )
    )
  );


-- 5. Settlements Table Policies
create policy "Select settlements policy" on public.settlements
  for select using (
    public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

create policy "Insert settlements policy" on public.settlements
  for insert with check (
    public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

create policy "Update settlements policy" on public.settlements
  for update using (
    public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );

create policy "Delete settlements policy" on public.settlements
  for delete using (
    public.check_membership(group_id) 
    or exists (select 1 from public.groups where id = group_id and created_by = auth.uid())
  );
