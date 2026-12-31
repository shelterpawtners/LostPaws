/**
 * The public "I'm adoptable" view of a shelter pet (issue 607 S6): the one row
 * `public_adoptable_pet` returns, turned into the lines the page shows. Pure.
 */
export type AdoptableRow = {
  shelter_name: string | null;
  pet_name: string | null;
  species: string | null;
  breed: string | null;
  sex: string | null;
  birth_year: number | null;
  photo_path: string | null;
};

export type Adoptable = {
  name: string;
  species?: string;
  shelter: string;
  photoPath?: string;
  facts: [label: string, value: string][];
};

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Undefined unless the row names both the pet and its shelter. */
export function toAdoptable(
  row: AdoptableRow | null | undefined,
): Adoptable | undefined {
  const name = row?.pet_name?.trim();
  const shelter = row?.shelter_name?.trim();
  if (!row || !name || !shelter) return undefined;
  const facts: Adoptable["facts"] = [];
  const species = row.species?.trim();
  if (species) facts.push(["Species", capital(species)]);
  if (row.breed?.trim()) facts.push(["Breed", row.breed.trim()]);
  if (row.sex === "female" || row.sex === "male")
    facts.push(["Sex", capital(row.sex)]);
  if (row.birth_year) facts.push(["Born", `About ${row.birth_year}`]);
  facts.push(["Shelter", shelter]);
  return {
    name,
    species,
    shelter,
    photoPath: row.photo_path ?? undefined,
    facts,
  };
}
