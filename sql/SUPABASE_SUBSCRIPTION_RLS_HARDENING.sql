-- Only RMRDC staff may create subscription entitlement records.
drop policy if exists subscriptions_staff_insert on public.platform_subscriptions;
create policy subscriptions_staff_insert
on public.platform_subscriptions
for insert to authenticated
with check (public.is_platform_staff());
