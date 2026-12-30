-- Standalone, non-destructive seed for RMRDC pilot plant opportunities.
-- Run manually: supabase db reset or psql -f supabase/seed_pilot_plants.sql

insert into public.technologies (
  title, summary, sector, trl, ip_status, source_catalog_id,
  raw_material_source, short_teaser, capital_required_ngn,
  pilot_capacity, commercial_target_capacity, payback_period_years,
  projected_irr_percent, deal_type, media, charts_data, pitch_deck_slides,
  verification_status, access_tier
)
values
  (
    'Pharmaceutical and Industrial Grade Talc Beneficiation Pilot Plant',
    'RMRDC pilot beneficiation line for producing pharmaceutical- and industrial-grade talc.',
    'Solid Minerals', 6, 'Patent/licensing pathway', 'pilot-talc-abuja',
    'Talc deposits in Niger and Kogi States',
    'Validated beneficiation line for purified talc with applications in pharma, cosmetics and industrial compounds.',
    185000000, '12 tonnes/day', '60 tonnes/day', 1.7, 38, 'Equity / JV',
    '{"hero_photo_url":"/images/pilot-plants/talc-pilot.jpg","cover_photo_url":"/images/pilot-plants/talc-pilot.jpg","gallery_photos":["/images/pilot-plants/talc-pilot-assembly.jpg","/images/pilot-plants/talc-pilot-output.jpg","/images/pilot-plants/talc-pilot-lab.jpg"],"walkthrough_video":{"provider":"youtube","playback_id":"","chapter_markers":[]}}'::jsonb,
    '{"unit_economics_per_ton":[{"label":"Feedstock","value":42000},{"label":"Processing","value":68000},{"label":"Quality control","value":18000},{"label":"Margin","value":105000}],"three_year_cashflow":[{"year":"Year 1","value":0},{"year":"Year 2","value":68000000},{"year":"Year 3","value":142000000}]}'::jsonb,
    '["Talc Beneficiation","Market Opportunity","Pilot Proof","Unit Economics","Scale-Up","Deal Terms"]'::jsonb,
    'Verified', 'Investor Brief'
  ),
  (
    'Kaolin Beneficiation Pilot Plant',
    'Modular beneficiation and calcination line for pharmaceutical and paint-grade kaolin.',
    'Solid Minerals', 6, 'Patent/licensing pathway', 'pilot-kaolin-bauchi',
    'Kaolin deposits in Bauchi and Niger States',
    'Local beneficiation process producing consistent kaolin grades for coatings, ceramics and pharmaceuticals.',
    185000000, '14 tonnes/day', '70 tonnes/day', 1.7, 41, 'Equity / JV',
    '{"hero_photo_url":"/images/pilot-plants/kaolin-pilot.jpg","cover_photo_url":"/images/pilot-plants/kaolin-pilot.jpg","gallery_photos":["/images/pilot-plants/kaolin-pilot-assembly.jpg","/images/pilot-plants/kaolin-pilot-output.jpg","/images/pilot-plants/kaolin-pilot-lab.jpg"],"walkthrough_video":{"provider":"youtube","playback_id":"","chapter_markers":[]}}'::jsonb,
    '{"unit_economics_per_ton":[{"label":"Feedstock","value":38000},{"label":"Processing","value":72000},{"label":"Quality control","value":22000},{"label":"Margin","value":118000}],"three_year_cashflow":[{"year":"Year 1","value":12000000},{"year":"Year 2","value":82000000},{"year":"Year 3","value":156000000}]}'::jsonb,
    '["Kaolin Beneficiation","Market Opportunity","Pilot Proof","Unit Economics","Scale-Up","Deal Terms"]'::jsonb,
    'Verified', 'Investor Brief'
  ),
  (
    'Modular Solar Cassava Dryer Pilot Plant',
    'Solar-assisted cassava drying system for low-cost, hygienic agro-processing.',
    'Agro-Processing', 7, 'Patent/licensing pathway', 'pilot-solar-cassava',
    'Cassava roots from Benue, Kogi and Oyo States',
    'A modular solar dryer designed to improve cassava product quality and reduce post-harvest losses.',
    95000000, '10 tonnes/day', '50 tonnes/day', 1.3, 44, 'Patent Licensing',
    '{"hero_photo_url":"/images/pilot-plants/cassava-dryer.jpg","cover_photo_url":"/images/pilot-plants/cassava-dryer.jpg","gallery_photos":["/images/pilot-plants/cassava-dryer-assembly.jpg","/images/pilot-plants/cassava-dryer-output.jpg","/images/pilot-plants/cassava-dryer-lab.jpg"],"walkthrough_video":{"provider":"youtube","playback_id":"","chapter_markers":[]}}'::jsonb,
    '{"unit_economics_per_ton":[{"label":"Feedstock","value":65000},{"label":"Solar operation","value":18000},{"label":"Quality control","value":12000},{"label":"Margin","value":76000}],"three_year_cashflow":[{"year":"Year 1","value":18000000},{"year":"Year 2","value":54000000},{"year":"Year 3","value":112000000}]}'::jsonb,
    '["Solar Cassava Dryer","Market Opportunity","Pilot Proof","Unit Economics","Scale-Up","Deal Terms"]'::jsonb,
    'Verified', 'Investor Brief'
  ),
  (
    'Bio-Waste to Biogas Reactor Unit',
    'Small-scale anaerobic digestion plant converting agricultural and municipal bio-waste into biogas.',
    'Waste-to-Wealth', 6, 'Patent/licensing pathway', 'pilot-biogas-reactor',
    'Organic waste and agricultural residues',
    'Modular biogas reactor for renewable fuel, digestate fertilizer and local waste recovery.',
    120000000, '20 tonnes feed/day', '100 tonnes feed/day', 1.5, 36, 'Equity / JV',
    '{"hero_photo_url":"/images/pilot-plants/biogas-reactor.jpg","cover_photo_url":"/images/pilot-plants/biogas-reactor.jpg","gallery_photos":["/images/pilot-plants/biogas-reactor-assembly.jpg","/images/pilot-plants/biogas-reactor-output.jpg","/images/pilot-plants/biogas-reactor-lab.jpg"],"walkthrough_video":{"provider":"youtube","playback_id":"","chapter_markers":[]}}'::jsonb,
    '{"unit_economics_per_ton":[{"label":"Feedstock","value":26000},{"label":"Digestion","value":39000},{"label":"Gas upgrading","value":18000},{"label":"Margin","value":69000}],"three_year_cashflow":[{"year":"Year 1","value":8000000},{"year":"Year 2","value":47000000},{"year":"Year 3","value":98000000}]}'::jsonb,
    '["Bio-Waste to Biogas","Market Opportunity","Pilot Proof","Unit Economics","Scale-Up","Deal Terms"]'::jsonb,
    'Verified', 'Investor Brief'
  )
on conflict (source_catalog_id) do nothing;
