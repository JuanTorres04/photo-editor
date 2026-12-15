-- Whether the people who open a link get a Download button (off for existing links)
alter table public.share_links add column allow_download boolean not null default false;