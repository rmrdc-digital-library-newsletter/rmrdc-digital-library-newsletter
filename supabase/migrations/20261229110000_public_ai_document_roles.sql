alter table public.technology_opportunities
  add column if not exists abstract text,
  add column if not exists executive_summary text,
  add column if not exists capex_range text,
  add column if not exists feedstock_state text,
  add column if not exists deal_structure text,
  add column if not exists academic_abstract text,
  add column if not exists investor_brief text,
  add column if not exists fabricator_notes text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'technology_opportunities_capex_range_check'
      and conrelid = 'public.technology_opportunities'::regclass
  ) then
    alter table public.technology_opportunities
      add constraint technology_opportunities_capex_range_check
      check (capex_range is null or capex_range in ('Up to ₦100M', '₦100M–₦150M', 'Over ₦150M', 'N/A'));
  end if;
end
$$;

create or replace view public.public_technology_opportunities
with (security_invoker = false) as
select id,title,short_summary,sector,category,institution,researcher_name,trl,
       problem_addressed,raw_material_availability,prototype_status,
       pilot_plant_availability,commercialisation_status,patent_ip_status,
       visibility,published_at,created_at,updated_at,
       abstract,executive_summary,capex_range,feedstock_state,deal_structure,
       academic_abstract,investor_brief,fabricator_notes
from public.technology_opportunities
where visibility='approved';

grant select on public.public_technology_opportunities to anon, authenticated;
