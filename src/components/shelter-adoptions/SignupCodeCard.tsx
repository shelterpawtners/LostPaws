import qrcode from "qrcode-generator";
import { useMemo } from "react";
import { Button } from "../../design/ui";
import { adoptionClaimUrl, formatSignupCode } from "../../lib/adopted-out";

/** The QR as our own SVG paths (no injected markup). Dark modules on light. */
function QrSvg({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < count; r++)
      for (let c = 0; c < count; c++)
        if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { size: count + 8, path: d };
  }, [value]);
  return (
    <svg
      className="signupQr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect className="signupQr__bg" width={size} height={size} />
      <path className="signupQr__fg" d={path} />
    </svg>
  );
}

/** The adopter's one-time code, its QR and a print action. */
export function SignupCodeCard({
  code,
  petName,
  shelterName,
  expiresAt,
}: {
  code: string;
  petName: string;
  shelterName: string;
  expiresAt: string | null;
}) {
  const url = adoptionClaimUrl(window.location.origin, code);
  const pretty = formatSignupCode(code);
  const expires = expiresAt
    ? new Date(expiresAt).toLocaleDateString(undefined, {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;
  return (
    <div className="signupCode" data-testid="signup-code">
      <p className="signupCode__lead">
        Give this to {petName}’s adopter. They sign up free, then scan the code
        or type it in to add {petName} with a confirmed adoption from{" "}
        {shelterName}.
      </p>
      <QrSvg value={url} label={`QR code for ${petName}’s sign-up code`} />
      <p className="signupCode__code">
        <span>Sign-up code</span>
        <strong aria-label={pretty.split("").join(" ")}>{pretty}</strong>
      </p>
      <p className="signupCode__meta">
        Works once{expires ? `, until ${expires}` : ""}. Enter it at{" "}
        <span className="signupCode__url">{window.location.host}/adopted</span>
      </p>
      <Button variant="secondary" size="sm" onClick={() => window.print()}>
        Print for the adopter
      </Button>
    </div>
  );
}
