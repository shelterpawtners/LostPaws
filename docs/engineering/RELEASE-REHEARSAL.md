# Release rehearsal: rebuild "production now" locally

A production **schema** dump (`supabase db dump --linked`) leaves out the storage policies, the storage buckets, the `auth_user_profile` trigger on `auth.users` and the reference rows. A rehearsal on the bare dump passes or fails for the wrong reasons. `scripts/rehearsal-supplement.sh` takes those from a clean replay of `main`.

Taking the production dump reads production and stays owner-gated. Everything below is local. Run it from Git Bash with Docker running, in scratch folders outside the repo.

1. **Replay `main`.** Copy `supabase/` from the released `main` SHA (`git archive origin/main supabase | tar -x -C <replay>`). Give the copy its own `project_id` and ports. In it, run `scripts/supabase-cli.sh start`, then `db reset --no-seed`. The seed must be off: seeded users and demo rows are not reference data.
2. **Generate the supplement.**
   `scripts/rehearsal-supplement.sh supplement supabase_db_<project_id> > supplement.sql`
3. **Record what `main` looks like.**
   `scripts/rehearsal-supplement.sh snapshot supabase_db_<project_id> > main.txt`
4. **Rebuild production.** Reset a stack that has the same config and an empty `supabase/migrations/` folder. Apply the production schema dump, then `supplement.sql`, each with `docker exec -i <container> psql -U postgres -d postgres -v ON_ERROR_STOP=1 < file`.
5. **Compare.** Take a second snapshot and `diff` it with `main.txt`. Explain every difference before going on: it is drift between production and `main`.
6. Apply the release's migrations, one transaction per file, and run its checks.

`pg_dump` warns about circular foreign keys while generating the supplement. That is expected: the supplement turns triggers and foreign-key checks off for its own transaction.

The supplement holds only what `main`'s migrations create. It does not copy production data, and it cannot show reference rows that someone added or changed by hand in production.
