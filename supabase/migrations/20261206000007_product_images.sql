-- Product photos. Each product can have one photo, stored in the public "products" bucket
-- (pack shots are public anyway, and the app can then show and cache them without a login).
-- Only managers and admins can upload, replace or remove photos.

alter table public.products add column image_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('products', 'products', true, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy product_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and public.is_manager());

create policy product_images_update on storage.objects for update to authenticated
  using (bucket_id = 'products' and public.is_manager());

create policy product_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'products' and public.is_manager());

-- listing the bucket through the API (reading a single photo by its address needs no policy)
create policy product_images_read on storage.objects for select to authenticated
  using (bucket_id = 'products');
