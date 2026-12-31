-- #607: a Guardian keeps the paper of their own adoption on the pet's profile.
--
-- The file stays where it is, in the private bucket adoption-evidence. It is
-- shown to the Guardian who adopted the pet, while they are still one of its
-- Guardians. A later Guardian or a co-Guardian added afterwards does not see
-- it, because the paper names the adopter. It is not a pet photo: it never
-- joins pet_media, so no card, public page or business screen can read it.

create function private.own_adoption_papers(p_user uuid)
returns table(pet_id uuid, paper_path text, adoption_date date, shelter_name text, verified_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.pet_id, coalesce(a.paperwork_path, e.evidence_path), r.adoption_date, r.shelter_name, s.verified_at
  from public.pet_adoption_record_sources s
  join public.pet_adoption_records r on r.id = s.adoption_record_id and r.record_status = 'verified'
  left join private.adoption_activations a
    on a.id = s.adoption_activation_id and a.status = 'accepted' and a.accepted_by = p_user
  left join public.adoption_evidence_reviews e
    on e.id = s.adoption_evidence_review_id and e.submitted_by = p_user
  where coalesce(a.paperwork_path, e.evidence_path) is not null
    and private.is_active_guardian(s.pet_id, p_user, array['primary', 'co_guardian'])
$$;

create function private.own_adoption_paper_file(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select starts_with(p_name, 'shelter/')
    and exists (select 1 from private.own_adoption_papers(auth.uid()) o where o.paper_path = p_name)
$$;
-- Opening only. A file the Guardian uploaded is already theirs to open.
create policy adoption_paper_adopter_open on storage.objects for select to authenticated
  using (bucket_id = 'adoption-evidence' and private.own_adoption_paper_file(name));

-- The caller's own adoption paper for one pet, or no row.
create function public.my_adoption_paper(p_pet_id uuid)
returns table(paper_path text, adoption_date date, shelter_name text)
language sql stable security definer set search_path = '' as $$
  select o.paper_path, o.adoption_date, o.shelter_name
  from private.own_adoption_papers(auth.uid()) o
  where o.pet_id = p_pet_id
    and exists (select 1 from storage.objects f where f.bucket_id = 'adoption-evidence' and f.name = o.paper_path)
  order by o.verified_at desc
  limit 1
$$;

revoke all on function private.own_adoption_papers(uuid), private.own_adoption_paper_file(text)
  from public, anon, authenticated;
grant execute on function private.own_adoption_paper_file(text) to authenticated;
revoke all on function public.my_adoption_paper(uuid) from public, anon;
grant execute on function public.my_adoption_paper(uuid) to authenticated;
