/** Shown beside third-party sign-in buttons, which skip the agreement box. */
export function ProviderAgreement() {
  return (
    <p className="providerAgreement">
      By continuing with Google or Facebook, you agree to the{" "}
      <a href="/terms" target="_blank" rel="noreferrer">
        Terms
      </a>{" "}
      and acknowledge the{" "}
      <a href="/privacy.html" target="_blank" rel="noreferrer">
        Privacy Notice
      </a>
      .
    </p>
  );
}
