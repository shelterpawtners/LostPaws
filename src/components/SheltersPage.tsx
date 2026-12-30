import { Button, Card, PageHeader } from "../design/ui";
import { AnimalWelfareDirectory } from "./AnimalWelfareDirectory";
import { listingCopy } from "../lib/directory-listings";
import "./partner-directory.css";
import "./animal-welfare-directory.css";

type Foundation = {
  learn: { label: string; to: string };
  primary: { label: string; to: string };
};

/** Public Michigan shelter directory and entry point for shelter sign-up. */
export function SheltersPage({ foundation }: { foundation: Foundation }) {
  return (
    <section className="section shell dirPage">
      <PageHeader
        title="Michigan shelters and rescues"
        lead="Find the animal shelters and rescues near you. Each page is prepared from public sources, such as the state shelter list or the organization's own site, and the organization can claim it at any time."
      />
      <AnimalWelfareDirectory />
      <Card as="section" aria-labelledby="shelter-register-title">
        <div className="dirShelterRegister">
          <h2 id="shelter-register-title">Do you run a shelter or rescue?</h2>
          <p>
            Search for your organization during sign-up to claim its page. If
            you can’t find it, you can register your organization.
          </p>
          <div className="actions">
            <Button to={foundation.primary.to}>{listingCopy.claimLabel}</Button>
            <Button variant="secondary" to={foundation.learn.to}>
              {foundation.learn.label}
            </Button>
          </div>
        </div>
      </Card>
    </section>
  );
}
