import { Button } from "../../design/ui";
import { ShelterCertifiedStamp } from "../pawsport/PawsPortBook";
import type { PetRecord } from "../pawsport/pawsport-record";
import { CertifiedSeal } from "../sheltercard/CertifiedSeal";

/** The cover is the card: navy cloth, a spine and the Shelter Certified patch. */
export function BookCover({
  pet,
  edition,
  openTo,
}: {
  pet?: PetRecord;
  edition: string;
  openTo: string;
}) {
  const cert =
    pet?.certification && !pet.certification.revoked
      ? pet.certification
      : undefined;
  return (
    <div className="scbCover">
      <div className="scbCoverBody">
        <p className="scbCoverEdition">{edition}</p>
        <h2 className="scbCoverTitle">
          {pet
            ? `${pet.identity.name}’s ShelterCARD`
            : "The Offer Rewards Book"}
        </h2>
        {pet?.passportNo && (
          <p className="scbCoverNo">
            Card number <span className="scbMono">{pet.passportNo}</span>
          </p>
        )}
        {cert && pet?.edition === "certified" ? (
          <>
            <CertifiedSeal className="scbSeal" />
            <p className="scbCoverNo">
              Certified {cert.issued} ·{" "}
              <span className="scbMono">{cert.code}</span>
            </p>
          </>
        ) : cert ? (
          <div className="scbPatch">
            <ShelterCertifiedStamp issued={cert.issued} code={cert.code} />
          </div>
        ) : pet ? (
          <p className="scbCoverNote">
            ShelterCARD rewards start when the shelter confirms{" "}
            {pet.identity.name}’s adoption.
          </p>
        ) : (
          <p className="scbCoverNote">
            This month’s ShelterCARD-only offers from Royal Oak businesses, for
            shelter pet Guardians.
          </p>
        )}
        <p className="scbCoverActions">
          <Button to={openTo}>
            {pet ? `Open ${pet.identity.name}’s book` : "Open the book"}
          </Button>
          {pet ? (
            <Button variant="secondary" to={`/pets/${pet.petId}/card`}>
              Show my card at the counter
            </Button>
          ) : (
            <Button variant="secondary" to="/participate/guardians">
              Get your ShelterCARD
            </Button>
          )}
        </p>
      </div>
    </div>
  );
}

/**
 * The back cover: the gold certification seal with the pet's name, shelter and
 * certificate number, and nothing from the adoption papers. Only for a pet the
 * server reports as certified (a verified adoption).
 */
export function BookBackCover({ pet }: { pet: PetRecord }) {
  const cert = pet.certification;
  return (
    <div className="scbCover">
      <div className="scbCoverBody scbBackBody">
        <CertifiedSeal className="scbSeal" />
        <p className="scbBackName">{pet.identity.name}</p>
        {cert?.shelter && <p>Adopted from {cert.shelter}</p>}
        {cert && (
          <p>
            Certificate <span className="scbMono">{cert.code}</span>
          </p>
        )}
      </div>
    </div>
  );
}
