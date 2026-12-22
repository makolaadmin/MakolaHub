-- 0026: every foreign key in public has a supporting index (schema rule, 00_schema_rules).
-- 0025 indexed kds_screens.group_id only where set; the rule wants a plain index.

drop index public.kds_screens_group_idx;
create index kds_screens_group_idx on public.kds_screens (group_id);
create index kds_hidden_groups_hidden_by_idx on public.kds_hidden_groups (hidden_by);
