-- R5 CB14 (#442), contract docs/data/CLAIM-VERIFICATION-CL-04B.md (founder
-- decisions on #400, 2026-12-08: email PIN only in v1 through the existing
-- email account, no staff calls, no paid SMS provider; local businesses are
-- approved by a correct PIN, shelters and rescues are confirmed by an
-- administrator after it).
--
-- Ownership-claim verification by PIN, on top of CL-04 (#453):
--   * listings gain a curated public_email and derived contact keys;
--   * verification attempts and an append-only send log live in `private`;
--   * the approval branch of review_organization_claim moves into
--     private.cl04_approve_claim, shared with PIN approval;
--   * claimant RPCs begin, resend and confirm; service-role RPCs issue the
--     PIN and record delivery (the claim-verification Edge Function); and
--     administrator reads for review.
-- Nothing here sends anything: the Edge Function does, and with no provider
-- configured it routes the claimant to today's manual review.
-- No plaintext PIN is stored anywhere. Limits are constants below, tunable
-- by migration.

-------------------------------------------------------------------------------
-- 1. Contact normalization (immutable; used by generated columns)
-------------------------------------------------------------------------------
-- Host of a website URL, lower case, without scheme, credentials, port, path
-- or a leading `www.`; null when there is no usable host.
create function private.cl04b_website_domain(p_url text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          split_part(split_part(split_part(regexp_replace(lower(btrim(coalesce(p_url, ''))), '^[a-z][a-z0-9+.-]*://', ''), '/', 1), '?', 1), '#', 1),
          '^.*@', ''),            -- credentials
        ':[0-9]*$|\.$', '', 'g'), -- port, trailing dot
      '^www\.', ''),
    '')
$$;

-- US numbers only: 10 digits, or 11 starting with 1, gives +1NXXNXXXXXX.
-- Null for extensions, letters, other countries, N11 codes and 555-01xx.
create function private.cl04b_normalize_us_phone(p_phone text) returns text
language plpgsql immutable parallel safe set search_path = '' as $$
declare
  v text := btrim(coalesce(p_phone, ''));
  d text;
begin
  if v = '' or v !~ '^\+?[0-9 ().-]+$' then
    return null;
  end if;
  if v like '+%' and v !~ '^\+1[^0-9]*[0-9]' then
    return null;
  end if;
  d := regexp_replace(v, '[^0-9]', '', 'g');
  if char_length(d) = 11 and d like '1%' then
    d := substring(d from 2);
  end if;
  if char_length(d) <> 10
     or d !~ '^[2-9][0-9]{2}[2-9][0-9]{6}$'
     or substring(d from 2 for 2) = '11'
     or substring(d from 5 for 2) = '11'
     or (substring(d from 4 for 3) = '555' and substring(d from 7 for 2) = '01') then
    return null;
  end if;
  return '+1' || d;
end $$;
revoke all on function private.cl04b_website_domain(text) from public, anon, authenticated;
revoke all on function private.cl04b_normalize_us_phone(text) from public, anon, authenticated;

-------------------------------------------------------------------------------
-- 2. Listing contact columns
-------------------------------------------------------------------------------
alter table public.organization_directory_listings
  add column public_email text check (public_email is null or (
    public_email = lower(public_email) and char_length(public_email) <= 254
    and public_email ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$')),
  add column website_domain text generated always as (private.cl04b_website_domain(website_url)) stored,
  add column public_phone_e164 text generated always as (private.cl04b_normalize_us_phone(public_phone)) stored,
  add column contact_changed_at timestamptz;
update public.organization_directory_listings set contact_changed_at = created_at;
alter table public.organization_directory_listings alter column contact_changed_at set not null;
create index organization_directory_listings_email_idx on public.organization_directory_listings(public_email) where public_email is not null;
create index organization_directory_listings_domain_idx on public.organization_directory_listings(website_domain) where website_domain is not null;
create index organization_directory_listings_phone_idx on public.organization_directory_listings(public_phone_e164) where public_phone_e164 is not null;

create function private.cl04b_touch_listing_contact() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.contact_changed_at := now();
  elsif new.public_email is distinct from old.public_email
        or new.website_url is distinct from old.website_url
        or new.public_phone is distinct from old.public_phone then
    new.contact_changed_at := now();
  else
    new.contact_changed_at := old.contact_changed_at;
  end if;
  return new;
end $$;
revoke all on function private.cl04b_touch_listing_contact() from public, anon, authenticated;
create trigger organization_directory_listings_contact_changed
  before insert or update on public.organization_directory_listings
  for each row execute function private.cl04b_touch_listing_contact();

-- Ownership claims may record a PIN method.
alter table public.organization_access_requests
  drop constraint if exists organization_access_requests_verification_method_check;
alter table public.organization_access_requests
  add constraint organization_access_requests_verification_method_check check (verification_method is null or verification_method in
    ('business_email_domain', 'phone_callback', 'document_review', 'platform_known', 'email_pin', 'phone_pin'));

-------------------------------------------------------------------------------
-- 3. Private tables
-------------------------------------------------------------------------------
-- Hosts whose addresses or sites do not belong to one business: a mailbox on
-- one of these (or a subdomain of one) never receives a claim PIN.
create table private.claim_shared_email_domains (
  domain text primary key check (domain = lower(domain) and domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  reason text not null check (reason in ('social', 'site_builder', 'directory', 'free_mail'))
);
insert into private.claim_shared_email_domains(domain, reason) values
  ('facebook.com', 'social'), ('fb.com', 'social'), ('instagram.com', 'social'), ('tiktok.com', 'social'),
  ('x.com', 'social'), ('twitter.com', 'social'), ('linkedin.com', 'social'), ('nextdoor.com', 'social'),
  ('youtube.com', 'social'), ('pinterest.com', 'social'), ('linktr.ee', 'social'),
  ('google.com', 'directory'), ('g.page', 'directory'), ('goo.gl', 'directory'), ('yelp.com', 'directory'),
  ('yellowpages.com', 'directory'), ('mapquest.com', 'directory'), ('bbb.org', 'directory'),
  ('tripadvisor.com', 'directory'), ('angi.com', 'directory'), ('thumbtack.com', 'directory'),
  ('petfinder.com', 'directory'), ('adoptapet.com', 'directory'), ('rescuegroups.org', 'directory'),
  ('shelterluv.com', 'directory'), ('petango.com', 'directory'), ('24petconnect.com', 'directory'),
  ('etsy.com', 'directory'), ('amazon.com', 'directory'),
  ('business.site', 'site_builder'), ('square.site', 'site_builder'), ('squareup.com', 'site_builder'),
  ('wixsite.com', 'site_builder'), ('wix.com', 'site_builder'), ('squarespace.com', 'site_builder'),
  ('godaddysites.com', 'site_builder'), ('weebly.com', 'site_builder'), ('wordpress.com', 'site_builder'),
  ('blogspot.com', 'site_builder'), ('carrd.co', 'site_builder'), ('webflow.io', 'site_builder'),
  ('myshopify.com', 'site_builder'), ('shopify.com', 'site_builder'), ('github.io', 'site_builder'),
  ('netlify.app', 'site_builder'), ('vercel.app', 'site_builder'),
  ('gmail.com', 'free_mail'), ('googlemail.com', 'free_mail'), ('yahoo.com', 'free_mail'), ('ymail.com', 'free_mail'),
  ('outlook.com', 'free_mail'), ('hotmail.com', 'free_mail'), ('live.com', 'free_mail'), ('msn.com', 'free_mail'),
  ('icloud.com', 'free_mail'), ('me.com', 'free_mail'), ('mac.com', 'free_mail'), ('aol.com', 'free_mail'),
  ('proton.me', 'free_mail'), ('protonmail.com', 'free_mail'), ('gmx.com', 'free_mail'), ('mail.com', 'free_mail'),
  ('zoho.com', 'free_mail'), ('comcast.net', 'free_mail'), ('att.net', 'free_mail'), ('sbcglobal.net', 'free_mail'),
  ('verizon.net', 'free_mail'), ('charter.net', 'free_mail');
revoke all on private.claim_shared_email_domains from public, anon, authenticated, service_role;

create table private.organization_claim_verifications (
  id uuid primary key default gen_random_uuid(),
  access_request_id uuid not null references public.organization_access_requests(id) on delete cascade,
  directory_listing_id uuid not null references public.organization_directory_listings(id),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('match_failed', 'manual_required', 'ready_to_send', 'awaiting_pin',
    'delivery_failed', 'locked', 'expired', 'verified', 'cancelled')),
  match_result jsonb not null default '{}'::jsonb,
  manual_reasons text[] not null default '{}',
  channel text not null check (channel in ('email', 'staff_call', 'sms', 'voice')),
  destination text,
  destination_kind text check (destination_kind is null or destination_kind in ('listing_email', 'domain_email', 'listing_phone')),
  code_mode text check (code_mode is null or code_mode in ('local', 'provider')),
  pin_hash text,
  pin_issued_at timestamptz,
  pin_expires_at timestamptz,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  send_count integer not null default 0 check (send_count between 0 and 3),
  last_sent_at timestamptz,
  provider text,
  provider_ref text,
  verified_at timestamptz,
  closed_at timestamptz,
  close_reason text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint claim_verification_open_has_destination check (status not in ('ready_to_send', 'awaiting_pin') or destination is not null),
  constraint claim_verification_awaiting_has_expiry check (status <> 'awaiting_pin' or (pin_expires_at is not null and code_mode is not null)),
  constraint claim_verification_local_has_hash check (status <> 'awaiting_pin' or code_mode = 'provider' or pin_hash is not null),
  constraint claim_verification_verified_at check ((status = 'verified') = (verified_at is not null))
);
create unique index organization_claim_verifications_open_unique
  on private.organization_claim_verifications(access_request_id) where status in ('ready_to_send', 'awaiting_pin');
create index organization_claim_verifications_request_idx on private.organization_claim_verifications(access_request_id, created_at);
create index organization_claim_verifications_requester_idx on private.organization_claim_verifications(requester_id, created_at);
create index organization_claim_verifications_listing_open_idx
  on private.organization_claim_verifications(directory_listing_id) where status in ('ready_to_send', 'awaiting_pin');
create trigger organization_claim_verifications_touch before update on private.organization_claim_verifications
  for each row execute function private.touch();
revoke all on private.organization_claim_verifications from public, anon, authenticated, service_role;

create table private.organization_claim_pin_sends (
  id uuid primary key default gen_random_uuid(),
  verification_id uuid not null references private.organization_claim_verifications(id) on delete cascade,
  destination text not null,
  channel text not null check (channel in ('email', 'staff_call', 'sms', 'voice')),
  provider text,
  provider_ref text,
  sent_by uuid references public.profiles(id),
  outcome text not null check (outcome in ('accepted', 'failed', 'blocked_budget')),
  provider_error_code text check (provider_error_code is null or char_length(provider_error_code) <= 120),
  sent_at timestamptz not null default now()
);
create index organization_claim_pin_sends_destination_idx on private.organization_claim_pin_sends(destination, sent_at);
create index organization_claim_pin_sends_channel_idx on private.organization_claim_pin_sends(channel, sent_at);
create index organization_claim_pin_sends_verification_idx on private.organization_claim_pin_sends(verification_id);
create trigger organization_claim_pin_sends_append_only before update or delete on private.organization_claim_pin_sends
  for each row execute function private.block_all_mutation();
revoke all on private.organization_claim_pin_sends from public, anon, authenticated, service_role;

-------------------------------------------------------------------------------
-- 4. Helpers
-------------------------------------------------------------------------------
create function private.cl04b_domain_eligible(p_domain text) returns boolean
language sql stable set search_path = '' as $$
  select p_domain is not null
     and p_domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'
     and not exists (select 1 from private.claim_shared_email_domains s
                     where p_domain = s.domain or p_domain like '%.' || s.domain)
$$;

create function private.cl04b_norm_name(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := btrim(regexp_replace(regexp_replace(replace(lower(coalesce(p, '')), '&', ' and '), '[''’]', '', 'g'),
                                 '[^a-z0-9]+', ' ', 'g'));
  w text;
begin
  v := regexp_replace(v, '^the ', '');
  loop
    w := regexp_replace(v, ' (inc|llc|l l c|co|corp|corporation|ltd|pllc|dba)$', '');
    exit when w = v;
    v := w;
  end loop;
  return v;
end $$;

-- Street tokens: lower case, unit parts dropped, USPS abbreviations.
create function private.cl04b_norm_street(p text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(coalesce(m.abbr, u.t) order by u.i), '{}')
  from unnest(string_to_array(btrim(regexp_replace(
         regexp_replace(regexp_replace(lower(coalesce(p, '')), '[''’]', '', 'g'), '(#|\m(suite|ste|unit|apt|apartment)\M).*$', ''),
         '[^a-z0-9]+', ' ', 'g')), ' ')) with ordinality u(t, i)
  left join (values ('street', 'st'), ('avenue', 'ave'), ('av', 'ave'), ('road', 'rd'), ('boulevard', 'blvd'),
                    ('drive', 'dr'), ('lane', 'ln'), ('court', 'ct'), ('place', 'pl'), ('parkway', 'pkwy'),
                    ('highway', 'hwy'), ('circle', 'cir'), ('terrace', 'ter'), ('square', 'sq'), ('trail', 'trl'),
                    ('north', 'n'), ('south', 's'), ('east', 'e'), ('west', 'w'), ('northeast', 'ne'),
                    ('northwest', 'nw'), ('southeast', 'se'), ('southwest', 'sw')) m(word, abbr) on m.word = u.t
  where u.t <> ''
$$;

-- Deterministic name and address match (contract: no fuzzy scoring).
create function private.cl04b_match(p_listing public.organization_directory_listings, p_name text, p_street text, p_postal text)
returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  ln text := private.cl04b_norm_name(p_listing.display_name);
  sn text := private.cl04b_norm_name(p_name);
  lt text[] := private.cl04b_norm_street(p_listing.street_address_1);
  st text[] := private.cl04b_norm_street(p_street);
  lp text := substring(regexp_replace(coalesce(p_listing.postal_code, ''), '[^0-9]', '', 'g') from 1 for 5);
  sp text := substring(regexp_replace(coalesce(p_postal, ''), '[^0-9]', '', 'g') from 1 for 5);
  l_num text;
  s_num text;
  l_rest text[] := lt;
  s_rest text[] := st;
  ltok text[] := string_to_array(ln, ' ');
  stok text[] := string_to_array(sn, ' ');
  v_name text;
  v_street text;
  v_postal text;
begin
  if lt[1] ~ '^[0-9]+[a-z]?$' then
    l_num := lt[1];
    l_rest := lt[2:];
  end if;
  if st[1] ~ '^[0-9]+[a-z]?$' then
    s_num := st[1];
    s_rest := st[2:];
  end if;
  if ln = '' or lp !~ '^[0-9]{5}$' or l_num is null or cardinality(l_rest) = 0 then
    return jsonb_build_object('result', 'incomplete');
  end if;
  v_postal := case when sp = lp then 'pass' else 'fail' end;
  v_street := case when s_num = l_num and cardinality(s_rest) > 0
                         and (s_rest = l_rest or s_rest <@ l_rest or l_rest <@ s_rest) then 'pass' else 'fail' end;
  v_name := case when sn <> '' and (sn = ln or ((stok <@ ltok or ltok <@ stok)
                         and (select count(distinct t) from unnest(stok) t where t = any(ltok)) >= 2)) then 'pass' else 'fail' end;
  return jsonb_build_object(
    'result', case when v_name = 'pass' and v_street = 'pass' and v_postal = 'pass' then 'pass' else 'fail' end,
    'verdicts', jsonb_build_object('name', v_name, 'street', v_street, 'postal_code', v_postal),
    'submitted', jsonb_build_object('name', sn, 'street_number', s_num, 'street_name', array_to_string(s_rest, ' '), 'postal_code', sp),
    'listing', jsonb_build_object('name', ln, 'street_number', l_num, 'street_name', array_to_string(l_rest, ' '), 'postal_code', lp));
end $$;

-- Another live listing or an organization shares this listing's email, own
-- website domain or phone. Shared hosts are not compared.
create function private.cl04b_shared_destination(p_listing public.organization_directory_listings) returns boolean
language sql stable set search_path = '' as $$
  with k as (
    select p_listing.public_email as email,
           case when private.cl04b_domain_eligible(p_listing.website_domain) then p_listing.website_domain end as domain,
           p_listing.public_phone_e164 as phone
  )
  select exists (
           select 1 from public.organization_directory_listings o, k
           where o.id <> p_listing.id and o.listing_status not in ('merged', 'suppressed')
             and ((k.email is not null and o.public_email = k.email)
               or (k.domain is not null and o.website_domain = k.domain)
               or (k.phone is not null and o.public_phone_e164 = k.phone)))
      or exists (
           select 1 from public.organizations g, k
           where (k.email is not null and lower(btrim(g.public_email)) = k.email)
              or (k.domain is not null and private.cl04b_website_domain(g.website_url) = k.domain)
              or (k.phone is not null and private.cl04b_normalize_us_phone(g.public_phone) = k.phone))
$$;

-- A claimant counts as a demo account when they belong to a demo organization
-- (profiles carry no demo flag).
create function private.cl04b_claimant_is_demo(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.organization_memberships m join public.organizations o on o.id = m.organization_id
                 where m.user_id = p_user and m.status = 'active' and o.is_demo)
$$;

-- 6 digits, rejection sampling over 24 random bits (no modulo bias).
create function private.cl04b_new_pin() returns text
language plpgsql volatile set search_path = '' as $$
declare
  b bytea;
  n integer;
begin
  loop
    b := extensions.gen_random_bytes(3);
    n := (get_byte(b, 0) << 16) | (get_byte(b, 1) << 8) | get_byte(b, 2);
    exit when n < 16000000;
  end loop;
  return lpad((n % 1000000)::text, 6, '0');
end $$;

create function private.cl04b_mask(p_destination text, p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_destination is null then null
    when p_kind = 'listing_phone' then '(' || substring(p_destination from 3 for 3) || ') ***-**' || right(p_destination, 2)
    else left(p_destination, 1) || '***@' || split_part(p_destination, '@', 2)
  end
$$;

-- What the claimant sees: `contested` never names another claimant.
create function private.cl04b_public_reasons(p_reasons text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct case r when 'contested' then 'manual_check' else r end), '{}')
  from unnest(coalesce(p_reasons, '{}')) r
$$;

create function private.cl04b_reason_message(p_code text) returns text
language sql immutable set search_path = '' as $$
  select case p_code
    when 'no_usable_destination' then 'This listing has no email we can send a code to, so our team will check your claim by hand.'
    when 'contact_recently_changed' then 'This listing''s contact details changed recently, so our team will check your claim by hand.'
    when 'shared_destination' then 'This listing shares contact details with another business, so our team will check your claim by hand.'
    when 'manual_check' then 'Your claim needs a quick manual check by our team.'
    when 'organization_type' then 'Shelters and rescues are confirmed by our team after the code.'
    when 'claimant_velocity' then 'Your account made other recent claims, so our team will check this one by hand.'
    when 'new_account' then 'New accounts are checked by our team, so we will review this claim by hand.'
    when 'send_budget_exhausted' then 'We cannot send more codes today, so our team will check your claim by hand.'
    when 'demo_mismatch' then 'Our team will check this claim by hand.'
    when 'possible_duplicate' then 'This business may already be on ShelterPawtners, so our team will connect your claim by hand.'
    when 'listing_incomplete' then 'This listing is missing address details, so our team will check your claim by hand.'
    else 'Our team will check this claim by hand.'
  end
$$;

create function private.cl04b_rate_limited(p_message text, p_retry_after integer) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%', p_message using errcode = '23514', hint = 'rate_limited',
    detail = greatest(coalesce(p_retry_after, 60), 1)::text;
end $$;

-- Per destination: 3 sends a day and 6 in 30 days, across all claimants.
-- A website-domain mailbox counts against its whole domain.
create function private.cl04b_check_destination_limits(p_destination text, p_kind text) returns void
language plpgsql set search_path = '' as $$
declare
  v_day integer;
  v_month integer;
  v_oldest_day timestamptz;
  v_oldest_month timestamptz;
begin
  select count(*) filter (where s.sent_at > now() - interval '24 hours'),
         count(*),
         min(s.sent_at) filter (where s.sent_at > now() - interval '24 hours'),
         min(s.sent_at)
    into v_day, v_month, v_oldest_day, v_oldest_month
  from private.organization_claim_pin_sends s
  where s.outcome in ('accepted', 'failed') and s.sent_at > now() - interval '30 days'
    and case when p_kind = 'domain_email' then s.destination like '%@' || split_part(p_destination, '@', 2)
             else s.destination = p_destination end;
  if v_month >= 6 then
    perform private.cl04b_rate_limited('Too many codes went to this business recently. Try again later',
      ceil(extract(epoch from v_oldest_month + interval '30 days' - now()))::integer);
  end if;
  if v_day >= 3 then
    perform private.cl04b_rate_limited('Too many codes went to this business today. Try again later',
      ceil(extract(epoch from v_oldest_day + interval '24 hours' - now()))::integer);
  end if;
end $$;

-- PIN emails sent today (UTC): the platform budget is 40.
create function private.cl04b_email_budget_left() returns integer
language sql stable set search_path = '' as $$
  select 40 - count(*)::integer from private.organization_claim_pin_sends s
  where s.channel = 'email' and s.outcome in ('accepted', 'failed')
    and s.sent_at >= (date_trunc('day', now() at time zone 'utc') at time zone 'utc')
$$;

create function private.cl04b_attempts_left(p_request_id uuid) returns integer
language sql stable set search_path = '' as $$
  select greatest(0, 5 - coalesce(sum(v.failed_attempts), 0))::integer
  from private.organization_claim_verifications v where v.access_request_id = p_request_id
$$;

create function private.cl04b_audit(p_actor uuid, p_action text, p_verification_id uuid, p_outcome text, p_context jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (p_actor, p_action, 'organization_claim_verification', p_verification_id, p_outcome, coalesce(p_context, '{}'::jsonb))
$$;

-- Closes open verifications for a claim or a listing.
create function private.cl04b_cancel_open(p_request_id uuid, p_listing_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  for v_id in
    update private.organization_claim_verifications v
    set status = 'cancelled', closed_at = now(), close_reason = p_reason, pin_hash = null
    where v.status in ('ready_to_send', 'awaiting_pin')
      and (v.access_request_id = p_request_id or v.directory_listing_id = p_listing_id)
    returning v.id
  loop
    perform private.cl04b_audit((select auth.uid()), 'organization_claim_verification.cancel', v_id, 'cancelled',
                                jsonb_build_object('reason', p_reason));
  end loop;
end $$;

create function private.cl04b_cancel_on_claim_decided() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.cl04b_cancel_open(new.id, null, 'claim_' || new.status);
  return null;
end $$;
create trigger organization_access_requests_cancel_claim_verification
  after update of status on public.organization_access_requests
  for each row when (old.status = 'pending' and new.status <> 'pending' and new.directory_listing_id is not null)
  execute function private.cl04b_cancel_on_claim_decided();

create function private.cl04b_cancel_on_listing_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.listing_status in ('suppressed', 'merged') and old.listing_status is distinct from new.listing_status then
    perform private.cl04b_cancel_open(null, new.id, 'listing_' || new.listing_status);
  end if;
  if new.public_email is distinct from old.public_email or new.website_url is distinct from old.website_url
     or new.public_phone is distinct from old.public_phone then
    perform private.cl04b_cancel_open(null, new.id, 'listing_contact_changed');
  end if;
  return null;
end $$;
create trigger organization_directory_listings_cancel_claim_verification
  after update on public.organization_directory_listings
  for each row execute function private.cl04b_cancel_on_listing_change();

do $$
declare
  f text;
begin
  foreach f in array array[
    'private.cl04b_domain_eligible(text)', 'private.cl04b_norm_name(text)', 'private.cl04b_norm_street(text)',
    'private.cl04b_match(public.organization_directory_listings, text, text, text)',
    'private.cl04b_shared_destination(public.organization_directory_listings)', 'private.cl04b_claimant_is_demo(uuid)',
    'private.cl04b_new_pin()', 'private.cl04b_mask(text, text)', 'private.cl04b_public_reasons(text[])',
    'private.cl04b_reason_message(text)', 'private.cl04b_rate_limited(text, integer)',
    'private.cl04b_check_destination_limits(text, text)', 'private.cl04b_email_budget_left()',
    'private.cl04b_attempts_left(uuid)', 'private.cl04b_audit(uuid, text, uuid, text, jsonb)',
    'private.cl04b_cancel_open(uuid, uuid, text)', 'private.cl04b_cancel_on_claim_decided()',
    'private.cl04b_cancel_on_listing_change()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-------------------------------------------------------------------------------
-- 5. Shared approval core (moved from review_organization_claim, #453)
-------------------------------------------------------------------------------
-- p_actor: the administrator, or null for a PIN approval (reviewed_by stays
-- null; the audit names the claimant who entered the PIN).
create function private.cl04_approve_claim(
  p_request_id uuid,
  p_actor uuid,
  p_verification_method text,
  p_note text default null,
  p_existing_organization_id uuid default null,
  p_verification_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.organization_access_requests;
  v_listing public.organization_directory_listings;
  v_org uuid;
begin
  select * into v_req from public.organization_access_requests r
  where r.id = p_request_id and r.directory_listing_id is not null for update;
  if not found then
    raise exception 'Claim not found' using errcode = 'P0002';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'This claim is already %', v_req.status using errcode = '23514', hint = 'already_decided';
  end if;
  if p_verification_method is null then
    raise exception 'Record how the claimant was verified' using errcode = '22023';
  end if;
  select * into v_listing from public.organization_directory_listings where id = v_req.directory_listing_id for update;
  if v_listing.listing_status not in ('unclaimed', 'claim_pending') then
    raise exception 'This listing is %', v_listing.listing_status using errcode = '23514',
      hint = case when v_listing.listing_status = 'claimed' then 'already_claimed' else 'listing_unavailable' end;
  end if;

  if p_existing_organization_id is not null then
    select o.id into v_org from public.organizations o where o.id = p_existing_organization_id;
    if v_org is null then
      raise exception 'Organization not found' using errcode = 'P0002';
    end if;
    if exists (select 1 from public.organization_directory_listings l where l.organization_id = v_org) then
      raise exception 'That organization already has a listing' using errcode = '23514', hint = 'organization_already_listed';
    end if;
  else
    insert into public.organizations(created_by, organization_type, organization_type_code, public_name, website_url,
                                     public_phone, public_email, status, is_demo)
    values (v_req.requester_id,
            (case v_listing.organization_type_code when 'shelter' then 'shelter' when 'rescue' then 'rescue'
                  else 'pet_business' end)::public.organization_type,
            v_listing.organization_type_code, v_listing.display_name, v_listing.website_url, v_listing.public_phone,
            v_listing.public_email, 'draft', v_listing.is_demo)
    returning id into v_org;
    if v_listing.city is not null or v_listing.street_address_1 is not null then
      insert into public.organization_locations(organization_id, location_type, street_address_1, city, state_province,
                                                postal_code, country_code, latitude, longitude, phone, is_primary,
                                                is_demo, created_by)
      values (v_org, 'physical', v_listing.street_address_1, v_listing.city, v_listing.state_province,
              v_listing.postal_code, v_listing.country_code, v_listing.latitude, v_listing.longitude,
              v_listing.public_phone, true, v_listing.is_demo, v_req.requester_id);
    end if;
    if v_listing.category_code is not null then
      insert into public.organization_categories(organization_id, category_id, is_primary, assigned_by)
      select v_org, c.id, true, p_actor from public.partner_categories c where c.code = v_listing.category_code;
    end if;
  end if;

  insert into public.organization_memberships(organization_id, user_id, role, status)
  values (v_org, v_req.requester_id, 'owner', 'active')
  on conflict (organization_id, user_id) do update set role = 'owner', status = 'active';

  update public.organization_access_requests
  set status = 'approved', reviewed_by = p_actor, reviewed_at = now(), verification_method = p_verification_method,
      resolution_reason = nullif(btrim(p_note), '')
  where id = v_req.id;
  update public.organization_access_requests
  set status = 'superseded', reviewed_by = p_actor, reviewed_at = now(), resolution_reason = 'Another claim was approved'
  where directory_listing_id = v_listing.id and status = 'pending' and id <> v_req.id;
  update public.organization_directory_listings
  set listing_status = 'claimed', organization_id = v_org
  where id = v_listing.id;

  insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
  values (coalesce(p_actor, v_req.requester_id), 'organization_claim.approve', 'organization_directory_listing', v_listing.id, 'success',
          jsonb_strip_nulls(jsonb_build_object(
            'request_id', v_req.id, 'organization_id', v_org, 'claimant_id', v_req.requester_id,
            'verification_method', p_verification_method,
            'linked_existing', p_existing_organization_id is not null,
            'decided_by', case when p_actor is null then 'pin' else 'administrator' end,
            'verification_id', p_verification_id)));
  return v_org;
end $$;
revoke all on function private.cl04_approve_claim(uuid, uuid, text, text, uuid, uuid) from public, anon, authenticated;

create or replace function public.review_organization_claim(
  p_request_id uuid,
  p_decision text,
  p_verification_method text default null,
  p_note text default null,
  p_existing_organization_id uuid default null
)
returns table(request_id uuid, status text, organization_id uuid, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := private.cl04_require_admin();
  v_req public.organization_access_requests;
  v_listing public.organization_directory_listings;
  v_target text;
begin
  if p_decision not in ('approve', 'decline') then
    raise exception 'Decision must be approve or decline' using errcode = '22023';
  end if;
  v_target := case p_decision when 'approve' then 'approved' else 'declined' end;

  select * into v_req from public.organization_access_requests r
  where r.id = p_request_id and r.directory_listing_id is not null for update;
  if not found then
    raise exception 'Claim not found' using errcode = 'P0002';
  end if;
  if v_req.requester_id = v_uid then
    raise exception 'You cannot review your own claim' using errcode = '42501';
  end if;
  select * into v_listing from public.organization_directory_listings where id = v_req.directory_listing_id for update;

  if v_req.status = v_target then
    return query select v_req.id, v_req.status, v_listing.organization_id, false;
    return;
  end if;
  if v_req.status <> 'pending' then
    raise exception 'This claim is already %', v_req.status using errcode = '23514', hint = 'already_decided';
  end if;

  if p_decision = 'decline' then
    if p_note is null or btrim(p_note) = '' then
      raise exception 'Say why the claim is declined' using errcode = '22023';
    end if;
    update public.organization_access_requests
    set status = 'declined', reviewed_by = v_uid, reviewed_at = now(), resolution_reason = btrim(p_note),
        verification_method = p_verification_method
    where id = v_req.id;
    perform private.cl04_settle_listing(v_listing.id);
    return query select v_req.id, 'declined'::text, null::uuid, true;
    return;
  end if;

  if p_verification_method is null then
    raise exception 'Record how the claimant was verified' using errcode = '22023';
  end if;
  return query select v_req.id, 'approved'::text,
    private.cl04_approve_claim(v_req.id, v_uid, p_verification_method, p_note, p_existing_organization_id), true;
end $$;

-------------------------------------------------------------------------------
-- 6. Curation: the public_email key
-------------------------------------------------------------------------------
-- p_listing keys: id (to update), display_name, organization_type_code,
-- category_code, website_url, public_phone, public_email, street_address_1,
-- city, state_province, postal_code, country_code, latitude, longitude,
-- source_system (code, default manual), source_reference, provenance_code
-- (default platform_admin), source_observed_at, is_demo. Status and the linked
-- organization change only through the claim and status RPCs.
create or replace function public.upsert_directory_listing(p_listing jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.cl04_require_admin();
  v_id uuid := nullif(p_listing->>'id', '')::uuid;
  v_source uuid;
begin
  if jsonb_typeof(p_listing) is distinct from 'object' then
    raise exception 'Listing must be a JSON object' using errcode = '22023';
  end if;
  select s.id into v_source from public.source_systems s where s.code = coalesce(nullif(p_listing->>'source_system', ''), 'manual');
  if v_source is null then
    raise exception 'Unknown source system' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.organization_directory_listings(
      display_name, organization_type_code, category_code, website_url, public_phone, public_email, street_address_1, city,
      state_province, postal_code, country_code, latitude, longitude, source_system_id, source_reference,
      provenance_code, source_observed_at, is_demo, created_by)
    values (
      btrim(p_listing->>'display_name'), p_listing->>'organization_type_code', nullif(p_listing->>'category_code', ''),
      nullif(btrim(p_listing->>'website_url'), ''), nullif(btrim(p_listing->>'public_phone'), ''),
      nullif(lower(btrim(p_listing->>'public_email')), ''),
      nullif(btrim(p_listing->>'street_address_1'), ''), nullif(btrim(p_listing->>'city'), ''),
      nullif(btrim(p_listing->>'state_province'), ''), nullif(btrim(p_listing->>'postal_code'), ''),
      coalesce(nullif(p_listing->>'country_code', ''), 'US'), (p_listing->>'latitude')::numeric,
      (p_listing->>'longitude')::numeric, v_source, nullif(btrim(p_listing->>'source_reference'), ''),
      coalesce(nullif(p_listing->>'provenance_code', ''), 'platform_admin'),
      (p_listing->>'source_observed_at')::timestamptz, coalesce((p_listing->>'is_demo')::boolean, false), v_uid)
    returning id into v_id;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'directory_listing.create', 'organization_directory_listing', v_id, 'success', '{}'::jsonb);
  else
    update public.organization_directory_listings set
      display_name = coalesce(btrim(p_listing->>'display_name'), display_name),
      organization_type_code = coalesce(p_listing->>'organization_type_code', organization_type_code),
      category_code = case when p_listing ? 'category_code' then nullif(p_listing->>'category_code', '') else category_code end,
      website_url = case when p_listing ? 'website_url' then nullif(btrim(p_listing->>'website_url'), '') else website_url end,
      public_phone = case when p_listing ? 'public_phone' then nullif(btrim(p_listing->>'public_phone'), '') else public_phone end,
      public_email = case when p_listing ? 'public_email' then nullif(lower(btrim(p_listing->>'public_email')), '') else public_email end,
      street_address_1 = case when p_listing ? 'street_address_1' then nullif(btrim(p_listing->>'street_address_1'), '') else street_address_1 end,
      city = case when p_listing ? 'city' then nullif(btrim(p_listing->>'city'), '') else city end,
      state_province = case when p_listing ? 'state_province' then nullif(btrim(p_listing->>'state_province'), '') else state_province end,
      postal_code = case when p_listing ? 'postal_code' then nullif(btrim(p_listing->>'postal_code'), '') else postal_code end,
      latitude = case when p_listing ? 'latitude' then (p_listing->>'latitude')::numeric else latitude end,
      longitude = case when p_listing ? 'longitude' then (p_listing->>'longitude')::numeric else longitude end,
      source_observed_at = case when p_listing ? 'source_observed_at' then (p_listing->>'source_observed_at')::timestamptz else source_observed_at end
    where id = v_id;
    if not found then
      raise exception 'Listing not found' using errcode = 'P0002';
    end if;
    insert into private.audit_events(actor_id, action, target_type, target_id, outcome, context)
    values (v_uid, 'directory_listing.update', 'organization_directory_listing', v_id, 'success',
            jsonb_build_object('fields', (select jsonb_agg(k) from jsonb_object_keys(p_listing) k where k <> 'id')));
  end if;
  return v_id;
end $$;

-------------------------------------------------------------------------------
-- 7. Claimant: begin
-------------------------------------------------------------------------------
-- outcome: send (state ready_to_send: the Edge Function issues and sends; or
-- awaiting_pin: a code is already out), manual_review or match_failed.
-- reasons are claimant-safe codes; for shelters and rescues a `send` carries
-- `organization_type` (an administrator confirms after the code).
create function public.begin_claim_verification(
  p_request_id uuid,
  p_business_name text,
  p_street_address text,
  p_postal_code text,
  p_channel text,
  p_domain_mailbox text default null
)
returns table(verification_id uuid, outcome text, state text, reasons text[], destination_display text, changed boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_req public.organization_access_requests;
  v_listing public.organization_directory_listings;
  v_prev private.organization_claim_verifications;
  v_match jsonb;
  v_reasons text[] := '{}';
  v_dest text;
  v_kind text;
  v_mailbox text;
  v_id uuid;
  v_status text;
  v_starts integer;
  v_oldest timestamptz;
  v_notice text[];
begin
  if v_uid is null then
    raise exception 'Sign in to verify a claim' using errcode = '42501';
  end if;
  if p_channel is null or p_channel not in ('email', 'sms', 'voice') then
    raise exception 'Choose email to receive a code' using errcode = '22023', hint = 'channel_unavailable';
  end if;
  select * into v_req from public.organization_access_requests r
  where r.id = p_request_id and r.requester_id = v_uid and r.directory_listing_id is not null for update;
  if not found then
    raise exception 'Claim not found' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'This claim has already been decided' using errcode = '23514', hint = 'already_decided';
  end if;
  select * into v_listing from public.organization_directory_listings where id = v_req.directory_listing_id for update;
  v_notice := case when v_listing.organization_type_code in ('shelter', 'rescue') then array['organization_type'] else '{}' end;

  -- An open attempt is returned unchanged (an expired one is closed first).
  select * into v_prev from private.organization_claim_verifications v
  where v.access_request_id = v_req.id and v.status in ('ready_to_send', 'awaiting_pin');
  if found then
    if v_prev.status = 'awaiting_pin' and v_prev.pin_expires_at <= now() then
      update private.organization_claim_verifications set status = 'expired', closed_at = now(), close_reason = 'expired', pin_hash = null
      where id = v_prev.id;
      perform private.cl04b_audit(v_uid, 'organization_claim_verification.confirm', v_prev.id, 'expired',
                                  jsonb_build_object('attempts_used', v_prev.failed_attempts));
    else
      return query select v_prev.id, 'send'::text, v_prev.status, v_notice,
                          private.cl04b_mask(v_prev.destination, v_prev.destination_kind), false;
      return;
    end if;
  end if;
  -- Locked, failed to match or verified: only an administrator decides now.
  select * into v_prev from private.organization_claim_verifications v
  where v.access_request_id = v_req.id and v.status in ('locked', 'match_failed', 'verified')
  order by v.created_at desc limit 1;
  if found then
    return query select v_prev.id, case when v_prev.status = 'match_failed' then 'match_failed' else 'manual_review' end,
                        v_prev.status, private.cl04b_public_reasons(v_prev.manual_reasons), null::text, false;
    return;
  end if;

  if nullif(btrim(p_business_name), '') is null or nullif(btrim(p_street_address), '') is null
     or nullif(btrim(p_postal_code), '') is null then
    raise exception 'Enter the business name, street address and postal code' using errcode = '22023';
  end if;
  select count(*), min(v.created_at) into v_starts, v_oldest from private.organization_claim_verifications v
  where v.requester_id = v_uid and v.created_at > now() - interval '24 hours';
  if v_starts >= 3 then
    perform private.cl04b_rate_limited('Too many verification attempts today. Try again later',
      ceil(extract(epoch from v_oldest + interval '24 hours' - now()))::integer);
  end if;

  v_match := private.cl04b_match(v_listing, p_business_name, p_street_address, p_postal_code);
  if v_match->>'result' = 'fail' then
    insert into private.organization_claim_verifications(access_request_id, directory_listing_id, requester_id, status,
                                                         match_result, channel, closed_at, close_reason, is_demo)
    values (v_req.id, v_listing.id, v_uid, 'match_failed', v_match, p_channel, now(), 'match_failed', v_listing.is_demo)
    returning id into v_id;
    perform private.cl04b_audit(v_uid, 'organization_claim_verification.begin', v_id, 'match_failed',
                                jsonb_build_object('channel', p_channel, 'verdicts', v_match->'verdicts'));
    return query select v_id, 'match_failed'::text, 'match_failed'::text, '{}'::text[], null::text, true;
    return;
  end if;
  if v_match->>'result' = 'incomplete' then
    v_reasons := v_reasons || 'listing_incomplete'::text;
  end if;

  -- Destination: always from the listing; the claimant may only name the
  -- mailbox on the listing's own website domain.
  if p_channel = 'email' then
    if nullif(btrim(p_domain_mailbox), '') is not null then
      v_mailbox := lower(btrim(p_domain_mailbox));
      if v_mailbox !~ '^[a-z0-9]([a-z0-9._%+-]{0,62}[a-z0-9])?$' or v_mailbox like '%..%' then
        raise exception 'Enter only the part of the address before the @' using errcode = '22023', hint = 'mailbox_invalid';
      end if;
      if not private.cl04b_domain_eligible(v_listing.website_domain) then
        raise exception 'This business''s website cannot receive a code. Leave the mailbox empty'
          using errcode = '22023', hint = 'domain_not_eligible';
      end if;
      v_dest := v_mailbox || '@' || v_listing.website_domain;
      v_kind := 'domain_email';
    elsif v_listing.public_email is not null then
      v_dest := v_listing.public_email;
      v_kind := 'listing_email';
    end if;
  elsif v_listing.public_phone_e164 is not null then
    v_dest := v_listing.public_phone_e164;
    v_kind := 'listing_phone';
  end if;

  if v_dest is null then
    v_reasons := v_reasons || 'no_usable_destination'::text;
  end if;
  if v_listing.contact_changed_at > now() - interval '30 days' then
    v_reasons := v_reasons || 'contact_recently_changed'::text;
  end if;
  if private.cl04b_shared_destination(v_listing) then
    v_reasons := v_reasons || 'shared_destination'::text;
  end if;
  if exists (select 1 from public.organization_access_requests r
             where r.directory_listing_id = v_listing.id and r.status = 'pending' and r.requester_id <> v_uid) then
    v_reasons := v_reasons || 'contested'::text;
  end if;
  if (select count(*) from public.organization_access_requests r
      where r.requester_id = v_uid and r.status = 'approved' and r.verification_method in ('email_pin', 'phone_pin')
        and r.reviewed_at > now() - interval '90 days') >= 2
     or exists (select 1 from public.organization_access_requests r
                where r.requester_id = v_uid and r.status = 'declined' and r.reviewed_at > now() - interval '90 days') then
    v_reasons := v_reasons || 'claimant_velocity'::text;
  end if;
  if (select u.created_at from auth.users u where u.id = v_uid) > now() - interval '24 hours' then
    v_reasons := v_reasons || 'new_account'::text;
  end if;
  if p_channel = 'email' and private.cl04b_email_budget_left() <= 0 then
    v_reasons := v_reasons || 'send_budget_exhausted'::text;
  end if;
  if v_listing.is_demo <> private.cl04b_claimant_is_demo(v_uid) then
    v_reasons := v_reasons || 'demo_mismatch'::text;
  end if;
  if exists (select 1 from public.partner_organization_candidates(v_listing.display_name, null, v_listing.website_url,
                                                                 v_listing.public_phone, v_listing.street_address_1,
                                                                 v_listing.city, v_listing.state_province)) then
    v_reasons := v_reasons || 'possible_duplicate'::text;
  end if;

  if cardinality(v_reasons) = 0 then
    perform private.cl04b_check_destination_limits(v_dest, v_kind);
  end if;
  v_status := case when cardinality(v_reasons) = 0 then 'ready_to_send' else 'manual_required' end;
  insert into private.organization_claim_verifications(access_request_id, directory_listing_id, requester_id, status,
                                                       match_result, manual_reasons, channel, destination, destination_kind,
                                                       closed_at, close_reason, is_demo)
  values (v_req.id, v_listing.id, v_uid, v_status, v_match, v_reasons, p_channel,
          case when v_status = 'ready_to_send' then v_dest end, case when v_status = 'ready_to_send' then v_kind end,
          case when v_status = 'manual_required' then now() end,
          case when v_status = 'manual_required' then 'manual_required' end, v_listing.is_demo)
  returning id into v_id;
  perform private.cl04b_audit(v_uid, 'organization_claim_verification.begin', v_id,
                              case when v_status = 'ready_to_send' then 'send' else 'manual_review' end,
                              jsonb_build_object('channel', p_channel, 'reasons', to_jsonb(v_reasons),
                                                 'verdicts', v_match->'verdicts', 'destination_kind', v_kind));
  if v_status = 'ready_to_send' then
    return query select v_id, 'send'::text, v_status, v_notice, private.cl04b_mask(v_dest, v_kind), true;
  else
    return query select v_id, 'manual_review'::text, v_status, private.cl04b_public_reasons(v_reasons), null::text, true;
  end if;
end $$;
revoke all on function public.begin_claim_verification(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.begin_claim_verification(uuid, text, text, text, text, text) to authenticated;

-------------------------------------------------------------------------------
-- 8. Service role: issue and record delivery
-------------------------------------------------------------------------------
-- outcome: send (pin is the plaintext code in local mode, null in provider
-- mode), manual_review (daily email budget reached), expired or cancelled.
-- The plaintext PIN exists only in this result.
create function public.issue_claim_pin(p_verification_id uuid, p_code_mode text default 'local')
returns table(outcome text, pin text, destination text, channel text, business_name text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_req_id uuid;
  v_v private.organization_claim_verifications;
  v_listing public.organization_directory_listings;
  v_pin text;
  v_expires timestamptz := now() + interval '30 minutes';
  v_current text;
begin
  if p_code_mode is null or p_code_mode not in ('local', 'provider') then
    raise exception 'Code mode must be local or provider' using errcode = '22023';
  end if;
  select v.access_request_id into v_req_id from private.organization_claim_verifications v where v.id = p_verification_id;
  if v_req_id is null then
    raise exception 'Verification not found' using errcode = 'P0002';
  end if;
  perform 1 from public.organization_access_requests r where r.id = v_req_id for update;
  select * into v_v from private.organization_claim_verifications v where v.id = p_verification_id for update;
  if v_v.status not in ('ready_to_send', 'awaiting_pin') then
    return query select v_v.status, null::text, null::text, v_v.channel, null::text, null::timestamptz;
    return;
  end if;
  if v_v.channel = 'email' and p_code_mode <> 'local' then
    raise exception 'Email codes are generated locally' using errcode = '22023';
  end if;
  if v_v.status = 'awaiting_pin' and v_v.pin_expires_at <= now() then
    update private.organization_claim_verifications set status = 'expired', closed_at = now(), close_reason = 'expired', pin_hash = null
    where id = v_v.id;
    return query select 'expired'::text, null::text, null::text, v_v.channel, null::text, null::timestamptz;
    return;
  end if;
  select * into v_listing from public.organization_directory_listings l where l.id = v_v.directory_listing_id;
  v_current := case v_v.destination_kind
    when 'listing_email' then v_listing.public_email
    when 'domain_email' then case when private.cl04b_domain_eligible(v_listing.website_domain)
                                  then split_part(v_v.destination, '@', 1) || '@' || v_listing.website_domain end
    when 'listing_phone' then v_listing.public_phone_e164 end;
  if v_current is distinct from v_v.destination or v_listing.listing_status not in ('unclaimed', 'claim_pending') then
    perform private.cl04b_cancel_open(v_v.access_request_id, null, 'listing_contact_changed');
    return query select 'cancelled'::text, null::text, null::text, v_v.channel, null::text, null::timestamptz;
    return;
  end if;
  if v_v.send_count >= 3 then
    perform private.cl04b_rate_limited('No more codes can be sent for this attempt', 60);
  end if;
  if v_v.last_sent_at > now() - interval '60 seconds' then
    perform private.cl04b_rate_limited('Wait a minute before asking for another code',
      ceil(extract(epoch from v_v.last_sent_at + interval '60 seconds' - now()))::integer);
  end if;
  perform private.cl04b_check_destination_limits(v_v.destination, v_v.destination_kind);
  if v_v.channel = 'email' and private.cl04b_email_budget_left() <= 0 then
    insert into private.organization_claim_pin_sends(verification_id, destination, channel, outcome)
    values (v_v.id, v_v.destination, v_v.channel, 'blocked_budget');
    update private.organization_claim_verifications
    set status = 'manual_required', manual_reasons = manual_reasons || 'send_budget_exhausted'::text,
        closed_at = now(), close_reason = 'manual_required', pin_hash = null
    where id = v_v.id;
    perform private.cl04b_audit(null, 'organization_claim_verification.send', v_v.id, 'blocked_budget',
                                jsonb_build_object('channel', v_v.channel,
                                                   'destination', private.cl04b_mask(v_v.destination, v_v.destination_kind)));
    return query select 'manual_review'::text, null::text, null::text, v_v.channel, null::text, null::timestamptz;
    return;
  end if;

  if p_code_mode = 'local' then
    v_pin := private.cl04b_new_pin();
  end if;
  update private.organization_claim_verifications
  set status = 'awaiting_pin', code_mode = p_code_mode,
      pin_hash = case when v_pin is not null then extensions.crypt(v_pin, extensions.gen_salt('bf', 10)) end,
      pin_issued_at = now(), pin_expires_at = v_expires, send_count = send_count + 1, last_sent_at = now()
  where id = v_v.id;
  return query select 'send'::text, v_pin, v_v.destination, v_v.channel, v_listing.display_name, v_expires;
end $$;
revoke all on function public.issue_claim_pin(uuid, text) from public, anon, authenticated;
grant execute on function public.issue_claim_pin(uuid, text) to service_role;

create function public.record_claim_pin_delivery(
  p_verification_id uuid,
  p_provider text,
  p_provider_ref text,
  p_outcome text,
  p_error_code text default null
)
returns table(state text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_v private.organization_claim_verifications;
  v_state text;
begin
  if p_outcome is null or p_outcome not in ('accepted', 'failed') then
    raise exception 'Outcome must be accepted or failed' using errcode = '22023';
  end if;
  if nullif(btrim(p_provider), '') is null or char_length(p_provider) > 40 then
    raise exception 'Name the provider' using errcode = '22023';
  end if;
  select * into v_v from private.organization_claim_verifications v where v.id = p_verification_id for update;
  if not found then
    raise exception 'Verification not found' using errcode = 'P0002';
  end if;
  if v_v.destination is null or v_v.send_count = 0 then
    raise exception 'No code was issued for this verification' using errcode = '23514', hint = 'not_issued';
  end if;
  insert into private.organization_claim_pin_sends(verification_id, destination, channel, provider, provider_ref, outcome,
                                                   provider_error_code)
  values (v_v.id, v_v.destination, v_v.channel, btrim(p_provider), nullif(btrim(p_provider_ref), ''), p_outcome,
          nullif(btrim(p_error_code), ''));
  v_state := v_v.status;
  if p_outcome = 'accepted' then
    update private.organization_claim_verifications set provider = btrim(p_provider), provider_ref = nullif(btrim(p_provider_ref), '')
    where id = v_v.id;
  elsif v_v.status = 'awaiting_pin' and v_v.send_count >= 3 then
    update private.organization_claim_verifications
    set status = 'delivery_failed', closed_at = now(), close_reason = 'delivery_failed', pin_hash = null, provider = btrim(p_provider)
    where id = v_v.id;
    v_state := 'delivery_failed';
  else
    update private.organization_claim_verifications set provider = btrim(p_provider) where id = v_v.id;
  end if;
  perform private.cl04b_audit(null, 'organization_claim_verification.send', v_v.id, p_outcome,
                              jsonb_strip_nulls(jsonb_build_object(
                                'channel', v_v.channel, 'provider', btrim(p_provider), 'error_code', nullif(btrim(p_error_code), ''),
                                'destination', private.cl04b_mask(v_v.destination, v_v.destination_kind))));
  return query select v_state;
end $$;
revoke all on function public.record_claim_pin_delivery(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_claim_pin_delivery(uuid, text, text, text, text) to service_role;

-------------------------------------------------------------------------------
-- 9. Claimant: resend and confirm
-------------------------------------------------------------------------------
create function public.request_claim_pin_resend(p_verification_id uuid)
returns table(verification_id uuid, state text, sends_left integer, resend_after timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_v private.organization_claim_verifications;
begin
  select * into v_v from private.organization_claim_verifications v
  where v.id = p_verification_id and v.requester_id = v_uid for update;
  if v_uid is null or not found then
    raise exception 'Verification not found' using errcode = '42501';
  end if;
  if v_v.channel <> 'email' then
    raise exception 'Only email codes can be resent' using errcode = '22023', hint = 'channel_unavailable';
  end if;
  if v_v.status = 'awaiting_pin' and v_v.pin_expires_at <= now() then
    update private.organization_claim_verifications set status = 'expired', closed_at = now(), close_reason = 'expired', pin_hash = null
    where id = v_v.id;
    v_v.status := 'expired';
  end if;
  if v_v.status <> 'awaiting_pin' then
    return query select v_v.id, v_v.status, 0, null::timestamptz;
    return;
  end if;
  if v_v.send_count >= 3 then
    perform private.cl04b_rate_limited('No more codes can be sent for this attempt', 60);
  end if;
  if v_v.last_sent_at > now() - interval '60 seconds' then
    perform private.cl04b_rate_limited('Wait a minute before asking for another code',
      ceil(extract(epoch from v_v.last_sent_at + interval '60 seconds' - now()))::integer);
  end if;
  return query select v_v.id, v_v.status, 3 - v_v.send_count, v_v.last_sent_at + interval '60 seconds';
end $$;
revoke all on function public.request_claim_pin_resend(uuid) from public, anon;
grant execute on function public.request_claim_pin_resend(uuid) to authenticated;

-- Shared by confirm_claim_pin (local codes) and record_provider_check (later
-- provider codes): attempt counting, lockout, † triggers and approval.
create function private.cl04b_settle_pin(p_verification_id uuid, p_requester uuid, p_pin text, p_provider_passed boolean)
returns table(state text, attempts_left integer, request_status text, organization_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_req_id uuid;
  v_req public.organization_access_requests;
  v_v private.organization_claim_verifications;
  v_listing public.organization_directory_listings;
  v_failed integer;
  v_oldest timestamptz;
  v_left integer;
  v_reasons text[] := '{}';
  v_org uuid;
  v_passed boolean;
begin
  select v.access_request_id into v_req_id from private.organization_claim_verifications v
  where v.id = p_verification_id and v.requester_id = p_requester;
  if v_req_id is null then
    raise exception 'Verification not found' using errcode = '42501';
  end if;
  select * into v_req from public.organization_access_requests r where r.id = v_req_id for update;
  select * into v_v from private.organization_claim_verifications v where v.id = p_verification_id for update;
  if v_v.status <> 'awaiting_pin' then
    return query select v_v.status, private.cl04b_attempts_left(v_req.id), v_req.status,
                        (select l.organization_id from public.organization_directory_listings l
                         where l.id = v_v.directory_listing_id and v_req.status = 'approved');
    return;
  end if;
  select count(*), min(a.created_at) into v_failed, v_oldest from private.audit_events a
  where a.actor_id = p_requester and a.action = 'organization_claim_verification.confirm'
    and a.outcome in ('wrong', 'locked') and a.created_at > now() - interval '1 hour';
  if v_failed >= 10 then
    perform private.cl04b_rate_limited('Too many wrong codes. Try again later',
      ceil(extract(epoch from v_oldest + interval '1 hour' - now()))::integer);
  end if;
  if v_v.pin_expires_at <= now() then
    update private.organization_claim_verifications set status = 'expired', closed_at = now(), close_reason = 'expired', pin_hash = null
    where id = v_v.id;
    perform private.cl04b_audit(p_requester, 'organization_claim_verification.confirm', v_v.id, 'expired',
                                jsonb_build_object('attempts_used', v_v.failed_attempts));
    return query select 'expired'::text, private.cl04b_attempts_left(v_req.id), v_req.status, null::uuid;
    return;
  end if;

  -- Compared only now, under the row lock, so a resend's new PIN wins.
  v_passed := case when v_v.code_mode = 'provider' then coalesce(p_provider_passed, false)
                   else p_pin is not null and v_v.pin_hash is not null
                        and extensions.crypt(p_pin, v_v.pin_hash) = v_v.pin_hash end;
  if not v_passed then
    update private.organization_claim_verifications set failed_attempts = failed_attempts + 1 where id = v_v.id;
    v_left := private.cl04b_attempts_left(v_req.id);
    if v_left = 0 then
      update private.organization_claim_verifications
      set status = 'locked', closed_at = now(), close_reason = 'locked', pin_hash = null
      where id = v_v.id;
    end if;
    perform private.cl04b_audit(p_requester, 'organization_claim_verification.confirm', v_v.id,
                                case when v_left = 0 then 'locked' else 'wrong' end,
                                jsonb_build_object('attempts_used', v_v.failed_attempts + 1));
    return query select case when v_left = 0 then 'locked' else 'wrong' end, v_left, v_req.status, null::uuid;
    return;
  end if;

  select * into v_listing from public.organization_directory_listings l where l.id = v_v.directory_listing_id;
  if v_listing.contact_changed_at > now() - interval '30 days' or v_listing.contact_changed_at > v_v.pin_issued_at then
    v_reasons := v_reasons || 'contact_recently_changed'::text;
  end if;
  if exists (select 1 from public.organization_access_requests r
             where r.directory_listing_id = v_listing.id and r.status = 'pending' and r.requester_id <> p_requester) then
    v_reasons := v_reasons || 'contested'::text;
  end if;
  if v_listing.organization_type_code in ('shelter', 'rescue') then
    v_reasons := v_reasons || 'organization_type'::text;
  end if;
  update private.organization_claim_verifications
  set status = 'verified', verified_at = now(), closed_at = now(), close_reason = 'verified', pin_hash = null,
      manual_reasons = v_reasons
  where id = v_v.id;
  perform private.cl04b_audit(p_requester, 'organization_claim_verification.confirm', v_v.id, 'verified',
                              jsonb_build_object('attempts_used', v_v.failed_attempts, 'reasons', to_jsonb(v_reasons)));
  if cardinality(v_reasons) = 0 then
    v_org := private.cl04_approve_claim(v_req.id, null,
                                        case when v_v.channel = 'email' then 'email_pin' else 'phone_pin' end,
                                        null, null, v_v.id);
  end if;
  return query select 'verified'::text, private.cl04b_attempts_left(v_req.id),
                      (select r.status from public.organization_access_requests r where r.id = v_req.id), v_org;
end $$;
revoke all on function private.cl04b_settle_pin(uuid, uuid, text, boolean) from public, anon, authenticated;

-- state: wrong, locked, expired, verified, or the attempt's current state.
-- request_status `approved` with organization_id means the PIN approved the
-- claim; `pending` after `verified` means an administrator confirms.
create function public.confirm_claim_pin(p_verification_id uuid, p_pin text)
returns table(state text, attempts_left integer, request_status text, organization_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_v private.organization_claim_verifications;
begin
  select * into v_v from private.organization_claim_verifications v
  where v.id = p_verification_id and v.requester_id = v_uid;
  if v_uid is null or not found then
    raise exception 'Verification not found' using errcode = '42501';
  end if;
  if v_v.code_mode = 'provider' then
    raise exception 'Confirm this code through the verification service' using errcode = '22023', hint = 'provider_mode';
  end if;
  if p_pin is null or btrim(p_pin) !~ '^[0-9]{6}$' then
    raise exception 'Enter the 6-digit code' using errcode = '22023', hint = 'pin_format';
  end if;
  return query select * from private.cl04b_settle_pin(v_v.id, v_uid, btrim(p_pin), null);
end $$;
revoke all on function public.confirm_claim_pin(uuid, text) from public, anon;
grant execute on function public.confirm_claim_pin(uuid, text) to authenticated;

-- Later provider mode: the Edge Function asks the provider to check the code,
-- then records the result here. Not called in v1.
create function public.record_provider_check(p_verification_id uuid, p_requester_id uuid, p_passed boolean)
returns table(state text, attempts_left integer, request_status text, organization_id uuid)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if p_passed is null then
    raise exception 'Record whether the code passed' using errcode = '22023';
  end if;
  if not exists (select 1 from private.organization_claim_verifications v where v.id = p_verification_id and v.code_mode = 'provider') then
    raise exception 'This verification does not use provider codes' using errcode = '22023', hint = 'local_mode';
  end if;
  return query select * from private.cl04b_settle_pin(p_verification_id, p_requester_id, null, p_passed);
end $$;
revoke all on function public.record_provider_check(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_provider_check(uuid, uuid, boolean) to service_role;

-------------------------------------------------------------------------------
-- 10. Reads
-------------------------------------------------------------------------------
-- The claimant's latest attempt. One row; state `none` before any attempt.
create function public.claim_verification_status(p_request_id uuid)
returns table(verification_id uuid, state text, channel text, destination_display text, expires_at timestamptz,
              attempts_left integer, sends_left integer, resend_after timestamptz, reasons text[], reason_messages text[],
              request_status text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
  v_req public.organization_access_requests;
  v_v private.organization_claim_verifications;
  v_reasons text[];
  v_type text;
begin
  select * into v_req from public.organization_access_requests r
  where r.id = p_request_id and r.requester_id = v_uid and r.directory_listing_id is not null;
  if v_uid is null or not found then
    raise exception 'Claim not found' using errcode = '42501';
  end if;
  select * into v_v from private.organization_claim_verifications v
  where v.access_request_id = v_req.id order by v.created_at desc, v.id limit 1;
  if not found then
    return query select null::uuid, 'none'::text, null::text, null::text, null::timestamptz,
                        private.cl04b_attempts_left(v_req.id), null::integer, null::timestamptz, '{}'::text[], '{}'::text[], v_req.status;
    return;
  end if;
  select l.organization_type_code into v_type from public.organization_directory_listings l where l.id = v_v.directory_listing_id;
  v_reasons := private.cl04b_public_reasons(v_v.manual_reasons
    || case when v_type in ('shelter', 'rescue') and v_v.status in ('ready_to_send', 'awaiting_pin') then array['organization_type'] else '{}' end);
  return query select
    v_v.id,
    case when v_v.status = 'awaiting_pin' and v_v.pin_expires_at <= now() then 'expired' else v_v.status end,
    v_v.channel,
    private.cl04b_mask(v_v.destination, v_v.destination_kind),
    case when v_v.status = 'awaiting_pin' then v_v.pin_expires_at end,
    private.cl04b_attempts_left(v_req.id),
    case when v_v.status = 'awaiting_pin' then 3 - v_v.send_count end,
    case when v_v.status = 'awaiting_pin' and v_v.send_count < 3 then v_v.last_sent_at + interval '60 seconds' end,
    v_reasons,
    coalesce((select array_agg(private.cl04b_reason_message(r) order by r) from unnest(v_reasons) r), '{}'),
    v_req.status;
end $$;
revoke all on function public.claim_verification_status(uuid) from public, anon;
grant execute on function public.claim_verification_status(uuid) to authenticated;

-- Administrators: every attempt and send for a claim (never a hash or PIN).
create function public.claim_verifications_for_review(p_request_id uuid)
returns table(verification_id uuid, status text, channel text, destination text, destination_kind text, code_mode text,
              match_result jsonb, manual_reasons text[], failed_attempts integer, send_count integer,
              pin_issued_at timestamptz, pin_expires_at timestamptz, last_sent_at timestamptz, provider text,
              provider_ref text, verified_at timestamptz, closed_at timestamptz, close_reason text,
              created_at timestamptz, sends jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select v.id, v.status, v.channel, v.destination, v.destination_kind, v.code_mode, v.match_result, v.manual_reasons,
         v.failed_attempts, v.send_count, v.pin_issued_at, v.pin_expires_at, v.last_sent_at, v.provider, v.provider_ref,
         v.verified_at, v.closed_at, v.close_reason, v.created_at,
         coalesce((select jsonb_agg(jsonb_build_object('destination', s.destination, 'channel', s.channel,
                                                       'provider', s.provider, 'provider_ref', s.provider_ref,
                                                       'sent_by', s.sent_by, 'outcome', s.outcome,
                                                       'provider_error_code', s.provider_error_code, 'sent_at', s.sent_at)
                                    order by s.sent_at, s.id)
                   from private.organization_claim_pin_sends s where s.verification_id = v.id), '[]'::jsonb)
  from private.organization_claim_verifications v
  where v.access_request_id = p_request_id
  order by v.created_at, v.id;
end $$;
revoke all on function public.claim_verifications_for_review(uuid) from public, anon;
grant execute on function public.claim_verifications_for_review(uuid) to authenticated;

-- Administrators: pending listing claims with their latest routing, and PIN
-- approvals of the last 30 days for after-the-fact review.
create function public.claim_review_queue()
returns table(queue text, request_id uuid, listing_id uuid, listing_name text, organization_type_code text,
              requester_id uuid, claimant_role_title text, request_status text, requested_at timestamptz,
              verification_id uuid, verification_status text, channel text, manual_reasons text[],
              verified_at timestamptz, verification_method text, decided_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.cl04_require_admin();
  return query
  select case when r.status = 'pending' then 'pending' else 'pin_approved' end,
         r.id, l.id, l.display_name, l.organization_type_code, r.requester_id, r.claimant_role_title, r.status,
         r.created_at, v.id, v.status, v.channel, v.manual_reasons, v.verified_at, r.verification_method, r.reviewed_at
  from public.organization_access_requests r
  join public.organization_directory_listings l on l.id = r.directory_listing_id
  left join lateral (select * from private.organization_claim_verifications x
                     where x.access_request_id = r.id order by x.created_at desc, x.id limit 1) v on true
  where r.status = 'pending'
     or (r.status = 'approved' and r.verification_method in ('email_pin', 'phone_pin') and r.reviewed_by is null
         and r.reviewed_at > now() - interval '30 days')
  order by (r.status <> 'pending'), r.created_at, r.id;
end $$;
revoke all on function public.claim_review_queue() from public, anon;
grant execute on function public.claim_review_queue() to authenticated;
