-- The share function reads these three tables with the server-side key, and nothing else
grant usage on schema public to service_role;
grant select on public.share_links to service_role;
grant select on public.photos to service_role;
grant select on public.edits to service_role;