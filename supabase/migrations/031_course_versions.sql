-- The original row is v1. All later editions are independent course rows.
begin;
create unique index if not exists training_edition_unique
 on public.training_courses (cohort_id,(content#>>'{edition,root}'),(content#>>'{edition,number}'))
 where content->'edition' is not null;
create unique index if not exists training_one_editable_version
 on public.training_courses (cohort_id,(content#>>'{edition,root}'))
 where status='draft' and content->'edition' is not null;
commit;
