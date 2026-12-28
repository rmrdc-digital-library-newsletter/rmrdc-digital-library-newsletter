-- Super Admin account management. Run once in the Supabase SQL Editor.
-- Bootstrap the first Super Admin separately using the instructions in README.md.

create table if not exists public.super_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_role_assignments (
  user_id uuid primary key references auth.users(id) on delete cascade,
  previous_role text not null,
  assigned_by uuid not null references auth.users(id),
  assigned_at timestamptz not null default now()
);

alter table public.super_admins enable row level security;
alter table public.admin_role_assignments enable row level security;

revoke all on public.super_admins, public.admin_role_assignments from anon, authenticated;
grant all on public.super_admins, public.admin_role_assignments to service_role;

create or replace function public.set_managed_admin_role(
  p_actor_id uuid,
  p_user_id uuid,
  p_is_admin boolean
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  current_role text;
  restored_role text;
begin
  if not exists (select 1 from public.super_admins where user_id = p_actor_id) then
    raise exception 'Super Admin access is required';
  end if;

  if exists (select 1 from public.super_admins where user_id = p_user_id) then
    raise exception 'Super Admin accounts cannot be changed here';
  end if;

  select role into current_role
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'The selected account has no profile';
  end if;

  if p_is_admin then
    if current_role <> 'admin' then
      insert into public.admin_role_assignments (user_id, previous_role, assigned_by)
      values (p_user_id, current_role, p_actor_id)
      on conflict (user_id) do nothing;

      update public.profiles set role = 'admin' where id = p_user_id;
    end if;
    return 'admin';
  end if;

  if current_role = 'admin' then
    select previous_role into restored_role
    from public.admin_role_assignments
    where user_id = p_user_id;

    update public.profiles
    set role = coalesce(restored_role, 'viewer')
    where id = p_user_id;

    delete from public.admin_role_assignments where user_id = p_user_id;
    return coalesce(restored_role, 'viewer');
  end if;

  return current_role;
end;
$function$;

revoke all on function public.set_managed_admin_role(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_managed_admin_role(uuid, uuid, boolean) to service_role;
