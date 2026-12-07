-- Names are tidied on the server too: trimmed, repeated spaces collapsed, and tags lower-cased
create function public.tidy_organize_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := regexp_replace(btrim(new.name), '\s+', ' ', 'g');
  if tg_table_name = 'tags' then
    new.name := lower(new.name);
  end if;
  return new;
end;
$$;

create trigger albums_tidy before insert or update of name on public.albums
  for each row execute function public.tidy_organize_name();
create trigger tags_tidy before insert or update of name on public.tags
  for each row execute function public.tidy_organize_name();

-- No hidden control characters in names
alter table public.albums add constraint albums_name_clean check (name !~ '[[:cntrl:]]');
alter table public.tags add constraint tags_name_clean check (name !~ '[[:cntrl:]]');

-- Each user can have at most 20 albums
create function public.enforce_album_quota()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if (select count(*) from public.albums where owner_id = new.owner_id) >= 20 then
    raise exception 'Album limit reached (20). Delete an album to create another.';
  end if;
  return new;
end;
$$;
create trigger albums_quota before insert on public.albums
  for each row execute function public.enforce_album_quota();

-- ...and at most 50 tags
create function public.enforce_tag_quota()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if (select count(*) from public.tags where owner_id = new.owner_id) >= 50 then
    raise exception 'Tag limit reached (50). Remove a tag from all of its photos to free one up.';
  end if;
  return new;
end;
$$;
create trigger tags_quota before insert on public.tags
  for each row execute function public.enforce_tag_quota();

-- A photo can carry at most 15 tags
create function public.enforce_photo_tag_quota()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.photo_tags where photo_id = new.photo_id and tag_id = new.tag_id) then
    return new;
  end if;
  if (select count(*) from public.photo_tags where photo_id = new.photo_id) >= 15 then
    raise exception 'A photo can have up to 15 tags.';
  end if;
  return new;
end;
$$;
create trigger photo_tags_quota before insert on public.photo_tags
  for each row execute function public.enforce_photo_tag_quota();