import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Field, LoadingState, Notice, PageHeader } from "../../design/ui";
import {
  loadCatalogOrganizations,
  type CatalogOrganization,
} from "../../lib/business-catalog";
import {
  resolveDefaultOrgId,
  selectedOrgStorageKey,
} from "../../lib/organization-selection";
import { PledgeStatement } from "../giving/PledgeStatement";
import { supabase } from "../../lib/supabase";
import { createBusinessReportsApi } from "./api";
import { BusinessMonthReports } from "./BusinessMonthReports";

/** The database lets these roles read and answer a report. */
const reportRoles = ["owner", "administrator", "publisher"];

/** A business checks and submits its month (issue 607). */
export function BusinessReportsPage({ userId }: { userId: string }) {
  const [orgs, setOrgs] = useState<CatalogOrganization[] | null>();
  const [orgId, setOrgId] = useState("");
  const api = useMemo(
    () => (supabase ? createBusinessReportsApi(supabase) : null),
    [],
  );

  useEffect(() => {
    let current = true;
    loadCatalogOrganizations(userId).then(
      (account) => {
        if (!current) return;
        const list = account.orgs.filter((o) => reportRoles.includes(o.role));
        let first = list[0]?.id ?? "";
        try {
          first = resolveDefaultOrgId(list, userId);
        } catch {
          // Browser storage can be unavailable. The selector still works.
        }
        setOrgs(list);
        setOrgId(first);
      },
      () => {
        if (current) setOrgs(null);
      },
    );
    return () => {
      current = false;
    };
  }, [userId]);

  return (
    <div className="business-reports-page">
      <Link className="textButton" to="/business">
        Back to business profile
      </Link>
      <PageHeader title="Business reports" />
      {orgs === undefined && <LoadingState>Loading</LoadingState>}
      {orgs === null && (
        <Notice tone="danger">
          That didn’t load. Check your connection and try again.
        </Notice>
      )}
      {orgs && !orgs.length && (
        <p>
          Only a business’s owner, administrator or publisher can see its
          reports.
        </p>
      )}
      {orgs && orgs.length > 1 && (
        <Field label="Business">
          <select
            value={orgId}
            onChange={(e) => {
              setOrgId(e.target.value);
              try {
                localStorage.setItem(
                  selectedOrgStorageKey(userId),
                  e.target.value,
                );
              } catch {
                /* Selection still works for this visit. */
              }
            }}
          >
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.public_name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {api && orgId && (
        <>
          <BusinessMonthReports key={orgId} api={api} organizationId={orgId} />
          <PledgeStatement
            key={`pledges-${orgId}`}
            organizationId={orgId}
            canPay={["owner", "administrator"].includes(
              orgs?.find((o) => o.id === orgId)?.role ?? "",
            )}
          />
        </>
      )}
    </div>
  );
}
