-- Create tables for SplitID

-- 1. Profiles Table (linked to auth.users)
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  name text not null,
  email text not null,
  public_user_id text not null unique,
  avatar_url text,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Groups Table
create table if not exists public.groups (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  avatar_url text,
  category text not null default 'trip', -- trip, home, food, event
  created_by uuid references public.profiles(id) on delete set null,
  invite_code text not null unique,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 3. Group Members Table
create table if not exists public.group_members (
  id uuid default gen_random_uuid() primary key,
  group_id uuid references public.groups(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  joined_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (group_id, user_id)
);

-- 4. Expenses Table
create table if not exists public.expenses (
  id uuid default gen_random_uuid() primary key,
  group_id uuid references public.groups(id) on delete cascade not null,
  amount numeric(12,2) not null check (amount > 0),
  description text not null,
  paid_by uuid references public.profiles(id) on delete cascade not null,
  split_type text not null check (split_type in ('equal', 'percentage', 'exact')),
  receipt_url text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 5. Expense Splits Table
create table if not exists public.expense_splits (
  id uuid default gen_random_uuid() primary key,
  expense_id uuid references public.expenses(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  amount numeric(12,2) not null check (amount >= 0),
  percentage numeric(5,2), -- stored if percentage split type is used
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (expense_id, user_id)
);

-- 6. Settlements Table
create table if not exists public.settlements (
  id uuid default gen_random_uuid() primary key,
  group_id uuid references public.groups(id) on delete cascade not null,
  payer_id uuid references public.profiles(id) on delete cascade not null,
  payee_id uuid references public.profiles(id) on delete cascade not null,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('cash', 'upi', 'bank_transfer')),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable Row Level Security (RLS) on all tables
alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements enable row level security;

-- Helper security definer function to avoid infinite recursion on group_members policies
create or replace function public.check_membership(gid uuid)
returns boolean security definer set search_path = public as $$
begin
  return exists (
    select 1 from public.group_members where group_id = gid and user_id = auth.uid()
  );
end;
$$ language plpgsql;

-- RLS Policies

-- Profiles:
-- Anyone logged in can read profile details (for searching by Split ID when adding members)
create policy "Authenticated users can select profiles" on public.profiles
  for select using (auth.role() = 'authenticated');

-- Profile owners can update their own profile
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id);

-- Groups:
-- Members can view their groups
create policy "Members can view groups" on public.groups
  for select using (public.check_membership(id));

-- Any logged in user can create a group
create policy "Authenticated users can create groups" on public.groups
  for insert with check (auth.role() = 'authenticated');

-- Members can update their groups (like editing name, avatar, etc.)
create policy "Members can update groups" on public.groups
  for update using (public.check_membership(id));

-- GroupMembers:
-- Any member can view group memberships in their groups
create policy "Members can view memberships" on public.group_members
  for select using (auth.uid() = user_id or public.check_membership(group_id));

-- Users can join themselves (creator or invite link) or members can add others
create policy "Users can join or add members" on public.group_members
  for insert with check (auth.uid() = user_id or public.check_membership(group_id));

-- Users can leave groups, or members can remove others
create policy "Members can delete memberships" on public.group_members
  for delete using (auth.uid() = user_id or public.check_membership(group_id));

-- Expenses:
-- Members can view expenses
create policy "Members can view expenses" on public.expenses
  for select using (public.check_membership(group_id));

-- Members can insert expenses
create policy "Members can insert expenses" on public.expenses
  for insert with check (public.check_membership(group_id));

-- Members can update expenses
create policy "Members can update expenses" on public.expenses
  for update using (public.check_membership(group_id));

-- Members can delete expenses
create policy "Members can delete expenses" on public.expenses
  for delete using (public.check_membership(group_id));

-- Expense Splits:
-- Members can view expense splits
create policy "Members can view splits" on public.expense_splits
  for select using (
    exists (
      select 1 from public.expenses
      where public.expenses.id = expense_id
      and public.check_membership(public.expenses.group_id)
    )
  );

-- Members can insert splits
create policy "Members can insert splits" on public.expense_splits
  for insert with check (
    exists (
      select 1 from public.expenses
      where public.expenses.id = expense_id
      and public.check_membership(public.expenses.group_id)
    )
  );

-- Members can update splits
create policy "Members can update splits" on public.expense_splits
  for update using (
    exists (
      select 1 from public.expenses
      where public.expenses.id = expense_id
      and public.check_membership(public.expenses.group_id)
    )
  );

-- Members can delete splits
create policy "Members can delete splits" on public.expense_splits
  for delete using (
    exists (
      select 1 from public.expenses
      where public.expenses.id = expense_id
      and public.check_membership(public.expenses.group_id)
    )
  );

-- Settlements:
-- Members can view settlements
create policy "Members can view settlements" on public.settlements
  for select using (public.check_membership(group_id));

-- Members can record settlements
create policy "Members can insert settlements" on public.settlements
  for insert with check (public.check_membership(group_id));

-- Members can update settlements
create policy "Members can update settlements" on public.settlements
  for update using (public.check_membership(group_id));

-- Members can delete settlements
create policy "Members can delete settlements" on public.settlements
  for delete using (public.check_membership(group_id));


-- Trigger function to automatically create a profile after user signup

-- Helper function to generate a unique random Split ID (e.g. SP-839201)
create or replace function public.generate_public_id()
returns text as $$
declare
  new_id text;
  done bool;
begin
  done := false;
  while not done loop
    new_id := 'SP-' || (floor(random() * 899999) + 100000)::text;
    select not exists (select 1 from public.profiles where public_user_id = new_id) into done;
  end loop;
  return new_id;
end;
$$ language plpgsql security definer;

-- Trigger handler function
create or replace function public.handle_new_user()
returns trigger as $$
declare
  username text;
begin
  username := coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1));
  
  insert into public.profiles (id, name, email, public_user_id, avatar_url)
  values (
    new.id,
    username,
    new.email,
    public.generate_public_id(),
    coalesce(new.raw_user_meta_data->>'avatar_url', null)
  );
  return new;
end;
$$ language plpgsql security definer;

-- Bind trigger to auth.users
create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
