-- Public researcher portfolio contains only RMRDC-approved opportunities.
-- Run after SUPABASE_RESEARCH_TO_INDUSTRY_V3_UPGRADE.sql.

create or replace view public.public_researcher_portfolio
with (security_invoker = false) as
select
  created_by as researcher_id,
  nullif(trim(researcher_name), '') as researcher_name,
  nullif(trim(institution), '') as institution,
  id as opportunity_id,
  title,
  short_summary,
  sector,
  trl,
  created_at
from public.technology_opportunities
where visibility = 'approved'
  and created_by is not null;

grant select on public.public_researcher_portfolio to anon, authenticated;
