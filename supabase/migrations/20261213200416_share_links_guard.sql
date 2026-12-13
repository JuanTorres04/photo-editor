-- A link can only point at a photo its creator owns, and each photo can have at most 10 links
create function public.guard_share_link()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.photos where id = new.photo_id and owner_id = new.owner_id) then
    raise exception 'You can only share your own photos.';
  end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.share_links where photo_id = new.photo_id) >= 10 then
      raise exception 'This photo already has 10 links. Remove an old one to create another.';
    end if;
    if new.expires_at is not null and new.expires_at <= now() then
      raise exception 'The expiry has to be in the future.';
    end if;
  end if;
  return new;
end;
$$;

create trigger share_links_guard
  before insert or update of photo_id, owner_id on public.share_links
  for each row execute function public.guard_share_link();