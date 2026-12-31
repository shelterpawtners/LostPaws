-- #607: the adopter holding a shelter's sign-up code can say the pet is not
-- theirs, as the emailed invitation already allows. Same rules, same record.

create function public.decline_adoption_signup_code(p_code text)
returns table(result text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := private.cl07b_normalize_code(p_code);
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if v_code is null then
    return query select 'unavailable'::text;
    return;
  end if;
  -- A used, replaced or expired code has a closed token and stays 'unavailable'.
  return query select d.result from public.decline_adoption_activation(private.cl07b_token_for(v_code)) d;
end $$;

revoke all on function public.decline_adoption_signup_code(text) from public, anon;
grant execute on function public.decline_adoption_signup_code(text) to authenticated;
comment on function public.decline_adoption_signup_code(text) is
  '#607: the signed-in person holding a sign-up code declines the adoption. Result: declined or unavailable.';
