-- Reset a staff member's two-step sign-in in Admin (owner request 2026-12-22; ADR-073,
-- SECURITY §8). An employee who lost their phone could only be helped from the Supabase
-- dashboard. Modelled on api.begin_staff_password_reset (0043): the admin's own session
-- passes every check here first, so the audit log names the admin; the web server then
-- removes the authenticator through the Auth admin API (packages/database/src/admin.ts).
--
-- Step 1 of the reset: signs the employee out everywhere and returns the auth user whose
-- authenticator the server removes. They set up an authenticator again at next sign-in
-- when their permissions need one. private.staff_target refuses the caller's own account
-- ("ask another admin"), so an admin's session cannot strip its own second factor.
create function api.begin_staff_mfa_reset(p_staff_member_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.staff_members;
begin
  perform private.require_staff_admin();
  v := private.staff_target(p_staff_member_id);
  if v.status not in ('active', 'invited') then
    raise exception 'MAKOLA_INVALID_INPUT: reactivate the account before resetting its two-step sign-in'
      using errcode = 'P0001';
  end if;
  perform private.end_staff_sessions(v.id, 'revoked');
  perform private.audit('staff.mfa_reset', 'staff_member', v.id, null, null);
  return v.auth_user_id;
end;
$$;

revoke all on function api.begin_staff_mfa_reset(uuid) from public, anon, authenticated;
grant execute on function api.begin_staff_mfa_reset(uuid) to authenticated;
