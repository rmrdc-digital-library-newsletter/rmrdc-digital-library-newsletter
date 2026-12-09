-- Multi-portal account roles and public knowledge-base read access.
-- Run after supabase/setup.sql and the existing authentication migrations.

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('researcher','investor','fabricator','library_user')),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

alter table public.user_roles enable row level security;

drop policy if exists "users read own portal roles" on public.user_roles;
create policy "users read own portal roles"
  on public.user_roles for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "users add own portal roles" on public.user_roles;
create policy "users add own portal roles"
  on public.user_roles for insert to authenticated
  with check (
    auth.uid() = user_id
    and role in ('researcher','investor','fabricator','library_user')
  );

grant select, insert on public.user_roles to authenticated;

create or replace function public.seed_user_portal_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  v_role := new.raw_user_meta_data->>'role';
  if v_role in ('researcher','investor','fabricator','library_user') then
    insert into public.user_roles(user_id, role)
    values (new.id, v_role)
    on conflict (user_id, role) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_seed_portal_role on auth.users;
create trigger on_auth_user_seed_portal_role
  after insert on auth.users
  for each row execute procedure public.seed_user_portal_role();

insert into public.user_roles(user_id, role)
select user_id, role
from public.platform_profiles
where role in ('researcher','investor','fabricator','library_user')
on conflict (user_id, role) do nothing;

insert into public.user_roles(user_id, role)
select id, role
from public.profiles
where role in ('researcher','investor','fabricator','library_user')
on conflict (user_id, role) do nothing;

-- Ensure anonymous and authenticated users can read public research outputs
-- even when an existing project's RLS policy differs from the baseline setup.
alter table public.publications enable row level security;
drop policy if exists "public read publications" on public.publications;
create policy "public read publications"
  on public.publications for select to anon, authenticated
  using (true);

grant select on public.publications to anon, authenticated;
grant select on public.publications_with_stats to anon, authenticated;

notify pgrst, 'reload schema';
