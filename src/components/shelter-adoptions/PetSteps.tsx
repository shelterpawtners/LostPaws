import { type ReactNode } from "react";
import { Check } from "lucide-react";
import { Badge, Button } from "../../design/ui";
import {
  certificationStatementVersion,
  currentStep,
  hasReportCard,
  isCertified,
  type ShelterPet,
  type StepId,
} from "../../lib/shelter-pets";
import { CertifyForm } from "./CertifyForm";
import { GuardianStep } from "./GuardianStep";
import { PetPhoto } from "./PetPhoto";
import { ReportCardForm } from "./ReportCardForm";
import { day, run } from "./shared";

type Done = (message: string) => Promise<void>;

/** The five steps of one pet, with the current one open. */
export function PetSteps({
  pet,
  shelterName,
  onDone,
}: {
  pet: ShelterPet;
  shelterName: string;
  /** Reloads the pet and shows the message. */
  onDone: Done;
}) {
  const current = currentStep(pet);
  const command = async (
    name: string,
    args: Record<string, unknown>,
    message: string,
  ) => {
    const { error } = await run(name, {
      p_shelter_pet_id: pet.shelter_pet_id,
      ...args,
    });
    if (error) return error;
    await onDone(message);
  };
  const advertised = pet.pet_status === "adoptable";

  const steps: {
    id: StepId;
    title: string;
    done: boolean;
    state: string;
    body: ReactNode;
  }[] = [
    {
      id: "add",
      title: "Add pet",
      done: true,
      state: `Added ${day(pet.created_at)}`,
      body: (
        <>
          <p className="petSteps__text">
            {pet.pet_name}’s profile and ShelterCARD are created
            {pet.certificate_code ? ` (${pet.certificate_code})` : ""}. Use Edit
            to change the pet’s details.
          </p>
          <PetPhoto pet={pet} onDone={onDone} />
        </>
      ),
    },
    {
      id: "report",
      title: "Report card",
      done: hasReportCard(pet),
      state: hasReportCard(pet) ? "Saved" : "Not started",
      body: pet.can_edit ? (
        <ReportCardForm
          initial={pet.report_card ?? {}}
          onSubmit={(card) =>
            command(
              "save_shelter_pet_report_card",
              { p_report_card: card },
              "Report card saved.",
            )
          }
        />
      ) : (
        <p className="petSteps__text">The report card can no longer change.</p>
      ),
    },
    {
      id: "certify",
      title: "Certify",
      done: isCertified(pet),
      state: pet.needs_recertify
        ? "Certify again: details changed"
        : pet.certified_at
          ? `Certified ${day(pet.certified_at)}${pet.certified_by_name ? ` by ${pet.certified_by_name}` : ""}`
          : "Not certified",
      body: pet.can_edit ? (
        <CertifyForm
          initial={pet.health_facts ?? []}
          onSubmit={(facts) =>
            command(
              "certify_shelter_pet",
              {
                p_statement_version: certificationStatementVersion,
                p_health_facts: facts,
              },
              `${pet.pet_name} is certified.`,
            )
          }
        />
      ) : (
        <p className="petSteps__text">Certification is closed for this pet.</p>
      ),
    },
    {
      id: "advertise",
      title: "Advertise",
      done: advertised,
      state: advertised ? "Marked adoptable" : "Optional",
      body: (
        <>
          <p className="petSteps__text">
            {advertised
              ? `${pet.pet_name} is marked adoptable.`
              : `Mark ${pet.pet_name} as adoptable. The pet’s details must be certified first.`}
          </p>
          {(pet.pet_status === "draft" || advertised) && pet.can_edit && (
            <Advertise
              adoptable={advertised}
              page={
                advertised && pet.certificate_code && !pet.needs_recertify
                  ? `/verify/${pet.certificate_code}`
                  : undefined
              }
              blocked={!advertised && !pet.can_set_adoptable}
              run={() =>
                command(
                  "set_shelter_pet_adoptable",
                  { p_adoptable: !advertised },
                  advertised
                    ? `${pet.pet_name} is no longer marked adoptable.`
                    : `${pet.pet_name} is marked adoptable.`,
                )
              }
              onError={onDone}
            />
          )}
        </>
      ),
    },
    {
      id: "adopted",
      title: "Adopted",
      done: pet.pet_status === "adopted",
      state:
        pet.pet_status === "adopted"
          ? "Guardian has the card"
          : pet.pet_status === "waiting_for_guardian"
            ? "Waiting for Guardian"
            : "No Guardian yet",
      body: (
        <GuardianStep pet={pet} shelterName={shelterName} onDone={onDone} />
      ),
    },
  ];

  return (
    <ol className="petSteps">
      {steps.map((step, i) => (
        <li key={step.id}>
          <details
            open={step.id === current}
            aria-current={step.id === current ? "step" : undefined}
          >
            <summary>
              <span className="petSteps__number" data-done={step.done}>
                {step.done ? <Check aria-hidden="true" /> : i + 1}
              </span>
              <span className="petSteps__title">
                <b>{step.title}</b>
                <span>{step.state}</span>
              </span>
              {step.id === current && <Badge tone="info">Next</Badge>}
            </summary>
            <div className="petSteps__body">{step.body}</div>
          </details>
        </li>
      ))}
    </ol>
  );
}

function Advertise({
  adoptable,
  page,
  blocked,
  run,
  onError,
}: {
  adoptable: boolean;
  /** The pet's public page, while it is shown. */
  page?: string;
  blocked: boolean;
  run: () => Promise<string | undefined>;
  onError: Done;
}) {
  return (
    <div className="adoptedPet__actions">
      {page && (
        <Button size="sm" to={page}>
          View and share
        </Button>
      )}
      <Button
        size="sm"
        variant={adoptable ? "secondary" : "primary"}
        disabled={blocked}
        onClick={async () => {
          const error = await run();
          if (error) await onError(error);
        }}
      >
        {adoptable ? "Stop advertising" : "Mark as adoptable"}
      </Button>
    </div>
  );
}
