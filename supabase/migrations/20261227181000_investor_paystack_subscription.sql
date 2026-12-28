alter table public.platform_subscriptions
  add column if not exists payment_reference text,
  add column if not exists paystack_transaction_id text,
  add column if not exists amount_kobo integer,
  add column if not exists currency text not null default 'NGN',
  add column if not exists paid_at timestamptz;

create unique index if not exists platform_subscriptions_payment_reference_idx
  on public.platform_subscriptions (payment_reference)
  where payment_reference is not null;

create unique index if not exists platform_subscriptions_paystack_transaction_idx
  on public.platform_subscriptions (paystack_transaction_id)
  where paystack_transaction_id is not null;

drop policy if exists subscriptions_staff_insert on public.platform_subscriptions;
create policy subscriptions_staff_insert
  on public.platform_subscriptions for insert to authenticated
  with check (public.is_platform_staff());

revoke insert, update, delete on public.platform_subscriptions from anon, authenticated;
grant select on public.platform_subscriptions to authenticated;
grant select, insert, update, delete on public.platform_subscriptions to service_role;

create or replace function public.has_active_platform_subscription(
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.platform_subscriptions s
    where s.user_id = p_user_id
      and s.status = 'active'
      and (s.starts_at is null or s.starts_at <= now())
      and (s.ends_at is null or s.ends_at > now())
      and (
        p_user_id = auth.uid()
        or auth.role() = 'service_role'
        or public.is_platform_staff()
      )
  );
$$;

revoke all on function public.has_active_platform_subscription(uuid) from public, anon;
grant execute on function public.has_active_platform_subscription(uuid) to authenticated, service_role;

create or replace function public.activate_investor_subscription(
  p_subscription_id uuid,
  p_user_id uuid,
  p_transaction_id text,
  p_paid_at timestamptz
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subscription public.platform_subscriptions%rowtype;
  v_latest_expiry timestamptz;
  v_ends_at timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Service-role access is required.'
      using errcode = '42501';
  end if;
  if p_transaction_id is null or btrim(p_transaction_id) = '' or p_paid_at is null then
    raise exception 'Verified payment details are required.';
  end if;

  perform 1 from auth.users where id = p_user_id for update;
  if not found then
    raise exception 'Investor account not found.';
  end if;

  select *
  into v_subscription
  from public.platform_subscriptions
  where id = p_subscription_id and user_id = p_user_id
  for update;
  if not found then
    raise exception 'Pending investor subscription not found.';
  end if;

  if v_subscription.status = 'active'
    and v_subscription.paystack_transaction_id = p_transaction_id then
    return v_subscription.ends_at;
  end if;
  if v_subscription.status <> 'pending'
    or v_subscription.plan_code <> 'investor_annual_25000'
    or v_subscription.amount_kobo <> 2500000
    or v_subscription.currency <> 'NGN' then
    raise exception 'Subscription is not eligible for activation.';
  end if;

  if exists (
    select 1 from public.platform_subscriptions s
    where s.user_id = p_user_id
      and s.status = 'active'
      and s.ends_at is null
  ) then
    raise exception 'This investor account already has non-expiring access.';
  end if;

  select max(s.ends_at)
  into v_latest_expiry
  from public.platform_subscriptions s
  where s.user_id = p_user_id
    and s.status = 'active'
    and s.ends_at > p_paid_at;

  v_ends_at := greatest(coalesce(v_latest_expiry, p_paid_at), p_paid_at) + interval '1 year';

  update public.platform_subscriptions
  set status = 'active',
      starts_at = p_paid_at,
      ends_at = v_ends_at,
      paystack_transaction_id = p_transaction_id,
      paid_at = p_paid_at,
      updated_at = now()
  where id = v_subscription.id;

  return v_ends_at;
end;
$$;

revoke all on function public.activate_investor_subscription(uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.activate_investor_subscription(uuid, uuid, text, timestamptz)
  to service_role;
