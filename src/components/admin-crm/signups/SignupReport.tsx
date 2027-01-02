import { useCallback, useEffect, useState } from "react";
import { Button, Notice } from "../../../design/ui";
import { supabase } from "../../../lib/supabase";
import { weekLabel, type SignupWeek, type Unconfirmed } from "./signups";

const people = (count: number) =>
  `${count} ${count === 1 ? "sign-up" : "sign-ups"}`;

/** Weekly sign-ups, a warning on a jump, and the unconfirmed clean-up. */
export function SignupReport() {
  const [weeks, setWeeks] = useState<SignupWeek[]>();
  const [unconfirmed, setUnconfirmed] = useState<Unconfirmed>();
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  const load = useCallback(async () => {
    const [report, counts] = await Promise.all([
      supabase!.rpc("platform_signup_report"),
      supabase!.rpc("platform_unconfirmed_signups"),
    ]);
    setFailed(Boolean(report.error || counts.error));
    setWeeks((report.data ?? []) as SignupWeek[]);
    setUnconfirmed((counts.data as Unconfirmed[] | null)?.[0]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function remove(count: number) {
    if (busy) return;
    setBusy(true);
    const { data, error } = await supabase!.rpc(
      "platform_remove_unconfirmed_signups",
      { p_expected: count },
    );
    setBusy(false);
    setAsking(false);
    setResult(
      error
        ? "Nothing was removed. The numbers may have changed, so check them and try again."
        : `${people(data as number)} removed.`,
    );
    await load();
  }

  if (!weeks) return <p role="status">Loading the weekly report…</p>;
  // A jump that began last week is still worth a look on Monday morning.
  const jump = weeks.slice(0, 2).find((week) => week.jump);
  return (
    <section aria-labelledby="signup-weeks-heading" className="signupWeeks">
      <h2 id="signup-weeks-heading">Week by week</h2>
      {failed && <p role="alert">The weekly report could not be loaded.</p>}
      {jump && (
        <Notice tone="warning" role="note">
          Sign-ups jumped: {jump.signups} in the week of{" "}
          {weekLabel(jump.week_start)}, when about {Math.round(jump.usual)} is
          usual. Check the names below, unless you ran an event or a campaign.
        </Notice>
      )}
      {weeks.length > 0 && (
        <>
          <p id="signup-weeks-note">
            New accounts by the week they joined. Weeks start on Monday, Detroit
            time.
          </p>
          <div
            className="signupWeeksScroll"
            tabIndex={0}
            role="group"
            aria-label="Weekly sign-ups table"
          >
            <table
              className="signupTotals"
              aria-labelledby="signup-weeks-heading"
              aria-describedby="signup-weeks-note"
            >
              <thead>
                <tr>
                  <th scope="col">Week of</th>
                  <th scope="col">Sign-ups</th>
                  <th scope="col">Look suspicious</th>
                  <th scope="col">Email confirmed</th>
                  <th scope="col">Not confirmed</th>
                  <th scope="col">Refused at sign-up</th>
                </tr>
              </thead>
              <tbody>
                {weeks.map((week, index) => (
                  <tr key={week.week_start}>
                    <th scope="row">
                      {weekLabel(week.week_start)}
                      {index === 0 && " (so far)"}
                    </th>
                    <td>
                      {week.signups}
                      {week.jump && " (jump)"}
                    </td>
                    <td>{week.suspicious}</td>
                    <td>{week.confirmed}</td>
                    <td>{week.unconfirmed}</td>
                    <td>{week.refused}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {unconfirmed && (
        <div className="signupCleanup">
          <p>
            {unconfirmed.removable > 0
              ? `${people(unconfirmed.removable)} never confirmed an email in 7 days and never signed in.`
              : "No old unconfirmed sign-ups to remove."}
            {unconfirmed.kept > 0 &&
              ` ${unconfirmed.kept} more ${unconfirmed.kept === 1 ? "is" : "are"} kept because other records use ${unconfirmed.kept === 1 ? "it" : "them"}.`}
          </p>
          {unconfirmed.removable > 0 &&
            (asking ? (
              <p>
                <b>
                  Remove {people(unconfirmed.removable)} for good? This can't be
                  undone.
                </b>{" "}
                <Button
                  size="sm"
                  variant="cancel"
                  aria-disabled={busy}
                  onClick={() => void remove(unconfirmed.removable)}
                >
                  Yes, remove them
                </Button>{" "}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setAsking(false)}
                >
                  Keep them
                </Button>
              </p>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAsking(true)}
              >
                Remove {people(unconfirmed.removable)}
              </Button>
            ))}
        </div>
      )}
      <p role="status">{result}</p>
    </section>
  );
}
