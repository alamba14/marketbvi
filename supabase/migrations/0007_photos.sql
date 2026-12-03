-- 0007 Photos in Supabase Storage. Until now a photo was a small JPEG kept inside the
-- row (photo_path held the image itself), so every request loaded every photo. Now the
-- phone uploads the photo to the private `photos` bucket and the row keeps only its
-- name, e.g. "2026-12/3f2c….jpg". Old rows that hold an image keep working.
--
-- Names are random, and they only reach a person together with order data the server
-- already lets them see. On top of that, Storage only answers people who have a role.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

create policy photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and exists (select 1 from public.memberships m where m.user_id = auth.uid()));

create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and exists (select 1 from public.memberships m where m.user_id = auth.uid()));
