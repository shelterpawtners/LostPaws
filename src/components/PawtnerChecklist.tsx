import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, Card } from "../design/ui";
import {
  businessCatalogPath,
  catalogPermissions,
  loadCatalogOrganizations,
  type CatalogOrganization,
} from "../lib/business-catalog";
import { resolveDefaultOrgId } from "../lib/organization-selection";
import { structuredOfferPath } from "../lib/structured-offer";
import { BusinessTermsUpdateNotice } from "./BusinessTermsUpdate";
import {
  PledgesEndingNotice,
  usePartnerPledges,
} from "./giving/PartnerPledges";
import { PawtnerOfferActivity } from "./PawtnerOfferActivity";
import { RewardRuleNotice } from "./RewardRuleNotice";
import "./pawtner-checklist.css";

type BusinessSetup =
  | { state: "loading" | "failed" }
  | {
      state: "ready";
      organization?: CatalogOrganization;
      canWrite: boolean;
    };

/** What needs the business now, on its home page as well as in Manage offers. */
function BusinessAlerts({ organizationId }: { organizationId: string }) {
  const pledges = usePartnerPledges(organizationId);
  return (
    <>
      <BusinessTermsUpdateNotice organizationId={organizationId} />
      <RewardRuleNotice organizationId={organizationId} />
      <PledgesEndingNotice pledges={pledges ?? []} />
    </>
  );
}

export function PawtnerChecklist({ userId }: { userId: string }) {
  const [attempt, setAttempt] = useState(0);
  const [setup, setSetup] = useState<BusinessSetup>({ state: "loading" });

  useEffect(() => {
    let current = true;
    void loadCatalogOrganizations(userId).then(
      ({ orgs, isPlatformAdmin }) => {
        if (!current) return;
        let organization = orgs[0];
        try {
          const selectedId = resolveDefaultOrgId(orgs, userId);
          organization =
            orgs.find(({ id }) => id === selectedId) ?? organization;
        } catch {
          // A browser with storage disabled can still use the business.
        }
        const canWrite =
          organization?.status === "active" &&
          catalogPermissions(organization.role, isPlatformAdmin).canEditCatalog;
        setSetup({ state: "ready", organization, canWrite });
      },
      () => {
        if (current) setSetup({ state: "failed" });
      },
    );
    return () => {
      current = false;
    };
  }, [attempt, userId]);

  return (
    <Card
      as="section"
      aria-labelledby="pawtner-checklist-title"
      className="pawtnerChecklist"
    >
      <h3 id="pawtner-checklist-title">Business setup</h3>
      {setup.state === "loading" && (
        <p role="status">Loading your businesses…</p>
      )}
      {setup.state === "failed" && (
        <>
          <p role="alert">We couldn’t load your businesses.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setSetup({ state: "loading" });
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </Button>
        </>
      )}
      {setup.state === "ready" &&
        (setup.organization ? (
          <>
            <BusinessAlerts organizationId={setup.organization.id} />
            <ul className="pawtnerChecklistList" role="list">
              <li>
                <strong className="pawtnerChecklistComplete">
                  <Check aria-hidden="true" />
                  Business added
                </strong>
                <p>{setup.organization.public_name}</p>
              </li>
              <li>
                <Link
                  to={
                    "/business?organization=" +
                    encodeURIComponent(setup.organization.id)
                  }
                >
                  Manage business profile
                </Link>
                <p>Review the details people see about your business.</p>
              </li>
              <li>
                <Link to={businessCatalogPath}>Business catalog</Link>
                <p>See the products and services your offers can cover.</p>
              </li>
              <li>
                <p>
                  {setup.canWrite
                    ? "Create a reward or check the offers you’ve saved."
                    : "View saved offers for this business."}
                </p>
                <Button to={structuredOfferPath}>Manage offers</Button>
              </li>
            </ul>
            <PawtnerOfferActivity organizationId={setup.organization.id} />
            <div className="pawtnerChecklistShortcuts">
              <Link to="/events">Manage events</Link>
              <Link to="/onboarding/petbiz">Add another business</Link>
            </div>
          </>
        ) : (
          <>
            <p>
              Add your business to set up a profile and start creating offers.
            </p>
            <Button to="/onboarding/petbiz">Complete your organization</Button>
          </>
        ))}
    </Card>
  );
}
