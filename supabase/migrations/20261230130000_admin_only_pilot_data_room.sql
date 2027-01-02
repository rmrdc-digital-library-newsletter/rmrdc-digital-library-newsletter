create or replace function public.is_data_room_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('admin', 'editor')
  );
$$;

revoke all on function public.is_data_room_admin() from public, anon;
grant execute on function public.is_data_room_admin() to authenticated, service_role;

revoke execute on function public.sign_nda_agreement(uuid, text, text, text) from authenticated;

drop policy if exists "Investor reads signed data room files" on public.data_room_files;
drop policy if exists "Staff manages data room files" on public.data_room_files;
create policy "Admins and editors manage private data room files"
  on public.data_room_files for all to authenticated
  using (public.is_data_room_admin())
  with check (public.is_data_room_admin());

drop policy if exists "Staff reads NDA records" on public.nda_agreements;
create policy "Admins and editors read NDA records"
  on public.nda_agreements for select to authenticated
  using (public.is_data_room_admin());

drop policy if exists "Investor reads signed NDA media" on public.media_assets;
drop policy if exists "Staff manages media assets" on public.media_assets;
create policy "Admins and editors read NDA media"
  on public.media_assets for select to authenticated
  using (requires_nda = true and public.is_data_room_admin());
create policy "Admins and editors manage media assets"
  on public.media_assets for all to authenticated
  using (public.is_data_room_admin())
  with check (public.is_data_room_admin());

drop policy if exists "Private NDA room objects" on storage.objects;
drop policy if exists "Staff upload NDA room objects" on storage.objects;
drop policy if exists "Staff update NDA room objects" on storage.objects;
drop policy if exists "Staff delete NDA room objects" on storage.objects;
create policy "Admins and editors read private NDA room objects"
  on storage.objects for select to authenticated
  using (bucket_id = 'nda-data-rooms' and public.is_data_room_admin());
create policy "Admins and editors upload private NDA room objects"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'nda-data-rooms' and public.is_data_room_admin());
create policy "Admins and editors update private NDA room objects"
  on storage.objects for update to authenticated
  using (bucket_id = 'nda-data-rooms' and public.is_data_room_admin())
  with check (bucket_id = 'nda-data-rooms' and public.is_data_room_admin());
create policy "Admins and editors delete private NDA room objects"
  on storage.objects for delete to authenticated
  using (bucket_id = 'nda-data-rooms' and public.is_data_room_admin());
