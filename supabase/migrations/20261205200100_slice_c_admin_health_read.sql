-- Slice C (#253): platform administrators may read health records.
-- Owner answer on #355 CLAUDE-12 (2026-12-05, in chat): "Add admin read".
-- Schema-only slice C: on `integration`, never in production without a
-- separate privacy and security approval. Read only; nobody writes these
-- tables yet. Practices, partners, former Guardians and anonymous callers
-- still read nothing.

do $admin_read$
declare
  v_table text;
begin
  foreach v_table in array array['pet_clinical_encounters','pet_vaccinations','pet_medications','pet_allergies',
                                 'pet_conditions','pet_measurements','pet_care_records','pet_health_documents'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select private.is_platform_admin()))',
                   v_table || '_admin_read', v_table);
  end loop;
end
$admin_read$;
