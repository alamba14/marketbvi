-- 0030 (founder 20/12): keep every Shop search with who made it, not only the ones that found nothing.
--   kind 'search' = searched and products came up; 'search_none' = nothing found (as before).
alter table activity drop constraint if exists activity_kind_check;
alter table activity add constraint activity_kind_check check (kind in ('screen', 'action', 'search', 'search_none'));
