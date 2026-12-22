-- Follow-up to 0016: the same function without a declared loop variable that the
-- FOR loop shadows (db:lint, plpgsql_check).
create or replace function private.random_code(p_length integer)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_code text := '';
  v_bytes bytea;
  v_byte integer;
begin
  while char_length(v_code) < p_length loop
    v_bytes := extensions.gen_random_bytes(16);
    for i in 0 .. 15 loop
      v_byte := get_byte(v_bytes, i);
      -- 248 = 8 × 31: dropping larger bytes keeps every character equally likely.
      if v_byte < 248 and char_length(v_code) < p_length then
        v_code := v_code || substr(v_alphabet, (v_byte % 31) + 1, 1);
      end if;
    end loop;
  end loop;
  return v_code;
end;
$$;

revoke all on function private.random_code(integer) from public, anon, authenticated;
