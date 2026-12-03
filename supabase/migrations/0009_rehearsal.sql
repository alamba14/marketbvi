-- 0009 Rehearsal: test kitchens and test vendors in the real database (src/domain/rehearsal.ts).
-- They only trade with each other, and only the team and people with a test role see them.
alter table properties add column is_test boolean not null default false;
alter table vendors add column is_test boolean not null default false;
