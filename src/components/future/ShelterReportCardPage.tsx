import { ArrowRight } from "lucide-react";
import { Button, PageHeader, Section } from "../../design/ui";
import "./shelter-report-card.css";

export function ShelterReportCardPage() {
  return (
    <article className="shelterReportCardPage">
      <section
        className="shelterReportCardHero"
        aria-labelledby="shelter-report-card-title"
      >
        <div className="sp-container shelterReportCardHeroInner">
          <PageHeader
            titleId="shelter-report-card-title"
            title="Digital Shelter Report Card"
            lead="A planned record of what a shelter or rescue learns about a pet in its care. It would give the shelter pet Guardian a starting point for the pet’s care and history after adoption."
          />
          <aside
            className="shelterReportCardNext"
            aria-labelledby="shelter-report-card-next"
          >
            <h2 id="shelter-report-card-next">For shelters and rescues</h2>
            <p>
              Find your shelter’s public listing to see how to claim it and
              manage its details.
            </p>
            <Button to="/shelters">
              Find your shelter listing <ArrowRight aria-hidden="true" />
            </Button>
          </aside>
        </div>
      </section>

      <Section
        className="shelterReportCardContents"
        aria-labelledby="shelter-report-card-contents"
      >
        <h2 id="shelter-report-card-contents">
          What the report card would include
        </h2>
        <dl>
          <div>
            <dt>Intake details</dt>
            <dd>
              The pet’s name, estimated age, intake date and the organization
              that cared for them, with photos and microchip details where
              available.
            </dd>
          </div>
          <div>
            <dt>Health and daily care</dt>
            <dd>
              Vaccination and treatment records the shelter chooses to share,
              alongside notes on food and routines. Guardians should consult a
              veterinarian for medical advice.
            </dd>
          </div>
          <div>
            <dt>Behavior observations</dt>
            <dd>
              What shelter staff and volunteers observed, including the pet’s
              preferences and interactions with people and other animals.
            </dd>
          </div>
        </dl>
      </Section>

      <Section
        tone="subtle"
        className="shelterReportCardHandoff"
        aria-labelledby="shelter-report-card-handoff"
      >
        <h2 id="shelter-report-card-handoff">
          How the record would carry forward
        </h2>
        <p>
          The report card would become part of the pet’s Digital Pet Passport
          when an authorized shelter staff member records the adoption and the
          Guardian accepts the handover.
        </p>
        <p>
          The plan keeps the shelter’s observations labeled with their source.
          The Guardian could add care history over time and choose what to
          share. Shelter staff would keep access to their own records.
        </p>
        <Button to="/passport" variant="secondary">
          Learn about the Digital Pet Passport <ArrowRight aria-hidden="true" />
        </Button>
      </Section>
    </article>
  );
}
