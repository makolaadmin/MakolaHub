-- 0110: Who owns the payment codes of 0103 (ADR-111): they are written in the cloud only (ADR-076).
insert into sync.ownership_rules (table_name, rule) values ('location_pay_codes', 'cloud');
create trigger location_pay_codes_cloud_owner before insert or update or delete on public.location_pay_codes
  for each statement execute function private.assert_cloud_owner();
