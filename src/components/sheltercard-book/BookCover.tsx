import { Button } from "../../design/ui";
import { ShelterCertifiedStamp } from "../pawsport/PawsPortBook";
import type { PetRecord } from "../pawsport/pawsport-record";
import {
  cardQrUrl,
  toShelterCard,
  type ShelterCardModel,
} from "../../lib/sheltercard-card";
import { ShelterCardBack, ShelterCardFront } from "../sheltercard/ShelterCard";

/**
 * The book's cover. For a certified pet it is the ShelterCARD's own front: one
 * object that opens like a book of offers. Otherwise there is no card to show,
 * so a navy cloth cover says what is still needed.
 */
export function BookCover({
  pet,
  card,
  edition,
  openTo,
}: {
  pet?: PetRecord;
  /** The pet's card, when it is certified. */
  card?: ShelterCardModel;
  edition: string;
  openTo: string;
}) {
  const cert =
    pet?.certification && !pet.certification.revoked
      ? pet.certification
      : undefined;
  const actions = (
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
  );
  if (card)
    return (
      <div className="scbCardCover">
        <section
          className="scFace"
          aria-label={`${card.petName}’s ShelterCARD, front`}
        >
          <ShelterCardFront model={card} />
        </section>
        <p className="scbCardNote">{edition}</p>
        {actions}
      </div>
    );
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
        {cert ? (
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
        {actions}
      </div>
    </div>
  );
}

/**
 * The back cover is the back of the same card. Only for a certified pet, so the
 * seal it carries is backed by a verified adoption.
 */
export function BookBackCover({
  card,
  shelterPage,
}: {
  card: ShelterCardModel;
  shelterPage?: string;
}) {
  return (
    <div className="scbCardCover">
      <section
        className="scFace"
        aria-label={`${card.petName}’s ShelterCARD, back`}
      >
        <ShelterCardBack
          model={card}
          shelterPage={{ href: shelterPage }}
          qrValue={
            card.code
              ? cardQrUrl(
                  window.location.origin,
                  card.code,
                  import.meta.env.BASE_URL,
                )
              : undefined
          }
        />
      </section>
    </div>
  );
}
