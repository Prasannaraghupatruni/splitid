-- 1. Upgrade trigger function to be extremely robust with fallbacks
create or replace function public.handle_new_user()
returns trigger as $$
declare
  username text;
  user_email text;
begin
  -- Robust fallback for emails (if null/undefined)
  user_email := coalesce(new.email, 'user_' || substring(new.id::text from 1 for 8) || '@splitid.com');
  
  -- Robust fallback for display names
  username := coalesce(
    new.raw_user_meta_data->>'name', 
    split_part(user_email, '@', 1), 
    'Member_' || substring(new.id::text from 1 for 8)
  );
  
  insert into public.profiles (id, name, email, public_user_id, avatar_url)
  values (
    new.id,
    username,
    user_email,
    public.generate_public_id(),
    coalesce(new.raw_user_meta_data->>'avatar_url', null)
  )
  on conflict (id) do nothing;
  
  return new;
end;
$$ language plpgsql security definer;

-- 2. Backfill query: Create profiles for all existing users in auth.users who do not have a profile row
insert into public.profiles (id, name, email, public_user_id)
select 
  id, 
  coalesce(raw_user_meta_data->>'name', split_part(email, '@', 1), 'Member_' || substring(id::text from 1 for 8)), 
  coalesce(email, 'user_' || substring(id::text from 1 for 8) || '@splitid.com'),
  public.generate_public_id()
from auth.users
where id not in (select id from public.profiles)
on conflict (id) do nothing;
