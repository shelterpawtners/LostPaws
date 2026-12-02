# Shelter data standards

External shelter records map into `pets`, `pet_external_identifiers`, and append-only `pet_lifecycle_events`. `source_systems` identifies the origin; `import_jobs` records each batch and its totals. Source identifiers are retained so imports are idempotent and traceable.

| External concept      | ShelterPawtners target                     |
| --------------------- | ------------------------------------------ |
| Animal record         | `pets`                                     |
| Source animal ID      | `pet_external_identifiers`                 |
| Intake/outcome record | `pet_lifecycle_events`                     |
| Shelter or rescue     | `organizations`                            |
| Import batch          | `import_jobs`                              |
| Source confidence     | `provenance_types` and verification status |

Initial canonical events cover intake, transfer, adoption, return, other live outcomes, euthanasia, death, and loss in care. Each maps to a Shelter Animals Count-style reporting category through reference data rather than application conditionals.

Rules:

- Never overwrite historical events because a later source differs.
- Preserve source system, external record ID, provenance, and verification state.
- Record rejects without discarding successful rows.
- Mark demo imports explicitly and exclude them from metrics and communications.
- Treat aggregate benchmarks as research data until license and intended use are confirmed.
- Keep full microchip values private by default.

## Crosswalk method for future authorized work

Use Shelter Animals Count reporting definitions for aggregate intake and outcome concepts. Preserve source version, cohort, denominator, coverage, collection date and permitted use. Keep aggregate research data separate from operational pet records. Verify redistribution rights before copying data or vocabularies.

For each candidate source use a documented contract and a synthetic or authorized sample. Record exact field, data type, cardinality, unit and precision, code system and allowed values, collection requirement, purpose, sensitivity and consent, provenance and verification, current table/column mapping, proposed gap, import/export direction, conflict behavior, validation and source access/license. Check migrations and tests before adding schema.

Own identity, guardianship, verification, eligibility and reward rules. Prefer authorized versioned adapters, scoped and revocable access, source-scoped identifiers, staged validation, explicit conflict review and auditable replay. Reuse canonical entities and preserve original meaning. Document vendor-by-vendor data coverage and partner feasibility separately. A documented interface is only a candidate until authorized and tested.
