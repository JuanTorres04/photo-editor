create index if not exists photos_owner_created_idx on public.photos (owner_id, created_at desc);
create index if not exists edit_versions_photo_idx on public.edit_versions (photo_id, created_at desc);
create index if not exists album_photos_photo_idx on public.album_photos (photo_id);
create index if not exists photo_tags_tag_idx on public.photo_tags (tag_id);
create index if not exists share_links_photo_idx on public.share_links (photo_id);
create index if not exists share_links_owner_idx on public.share_links (owner_id);
create index if not exists presets_owner_idx on public.presets (owner_id);