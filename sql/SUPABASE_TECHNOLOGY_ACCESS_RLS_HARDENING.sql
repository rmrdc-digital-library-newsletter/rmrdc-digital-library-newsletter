-- Limit full approved opportunity records to active subscribers and RMRDC staff.
-- Public discovery remains available through public_technology_opportunities.
drop policy if exists tech_public_read on public.technology_opportunities;
create policy tech_public_read
on public.technology_opportunities
for select to authenticated
using (
  public.is_platform_staff()
  or created_by = auth.uid()
  or (
    visibility = 'approved'
    and public.has_active_subscription(auth.uid())
  )
);
