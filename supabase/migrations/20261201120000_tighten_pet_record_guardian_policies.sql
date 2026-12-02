-- Tighten guardian policy predicates on pet record tables.
--
-- Additive, forward-only: replaces four row-level security policies with
-- table-qualified predicates. No grant changes, no data changes, and no edits
-- to historical migrations. Every other clause is kept identical.

drop policy if exists pet_identifiers_guardian_read on public.pet_identifiers;
create policy pet_identifiers_guardian_read on public.pet_identifiers
  for select to authenticated
  using (
    exists (
      select 1 from public.guardianships g
      where g.pet_id = pet_identifiers.pet_id
        and g.guardian_id = (select auth.uid())
        and g.ended_at is null
    )
  );

drop policy if exists pet_identifiers_guardian_add on public.pet_identifiers;
create policy pet_identifiers_guardian_add on public.pet_identifiers
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.guardianships g
      where g.pet_id = pet_identifiers.pet_id
        and g.guardian_id = (select auth.uid())
        and g.ended_at is null
    )
  );

drop policy if exists pet_external_guardian_read on public.pet_external_identifiers;
create policy pet_external_guardian_read on public.pet_external_identifiers
  for select to authenticated
  using (
    exists (
      select 1 from public.guardianships g
      where g.pet_id = pet_external_identifiers.pet_id
        and g.guardian_id = (select auth.uid())
        and g.ended_at is null
    )
  );

drop policy if exists lifecycle_guardian_read on public.pet_lifecycle_events;
create policy lifecycle_guardian_read on public.pet_lifecycle_events
  for select to authenticated
  using (
    exists (
      select 1 from public.guardianships g
      where g.pet_id = pet_lifecycle_events.pet_id
        and g.guardian_id = (select auth.uid())
        and g.ended_at is null
    )
    or (
      organization_id is not null
      and private.can_manage_org(organization_id, array['owner','administrator','publisher','member'])
    )
  );
