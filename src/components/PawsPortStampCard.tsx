/**
 * LOCAL TEST ONLY (#556). The home page PawsPort example with the Certified
 * Shelter Pet Stamp, in two versions:
 *
 * - Every device: the real HTML card with a CSS light sheen, a small tilt and
 *   a one-time stamp "press". Works in Safari, Firefox and Chrome.
 * - Chrome 157+ extra: the same HTML card drawn into a canvas with
 *   HTML-in-Canvas, adding worn-ink texture on the stamp, a light pass and
 *   "save as image" of the real card.
 *
 * Reduced motion: no tilt, no moving light, no press animation.
 */
import { PawPrint, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import "./pawsport-stamp.css";

type HicCanvas = HTMLCanvasElement & {
  requestPaint?: () => void;
  onpaint: ((e: Event) => void) | null;
};
type HicContext = CanvasRenderingContext2D & {
  drawElementImage: (
    el: Element,
    dx: number,
    dy: number,
    dw?: number,
    dh?: number,
  ) => void;
};

const PAD = 32;

export function supportsHtmlInCanvas() {
  if (typeof document === "undefined") return false;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("content", "drawable");
  return (canvas as unknown as { content?: string }).content === "drawable";
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/** White speckles, drawn once: invisible on the white card, wear on the ink. */
function makeInkWear(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < size * 6; i++) {
    const r = rand() * 1.6 + 0.3;
    g.fillStyle = `rgba(255,255,255,${0.35 + rand() * 0.55})`;
    g.beginPath();
    g.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

function CertifiedStamp({ drawable }: { drawable: boolean }) {
  const attrs = drawable ? ({ drawable: "" } as Record<string, string>) : {};
  return (
    <span {...attrs} className="ppStamp" role="img" aria-label="Certified Shelter Pet Stamp">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <defs>
          <path id="ppArcTop" d="M 18 60 A 42 42 0 0 1 102 60" />
          <path id="ppArcBottom" d="M 24 60 A 36 36 0 0 0 96 60" />
        </defs>
        <circle cx="60" cy="60" r="56" className="ppStampRing" />
        <circle cx="60" cy="60" r="49" className="ppStampRingThin" />
        <text className="ppStampText">
          <textPath href="#ppArcTop" startOffset="50%" textAnchor="middle">
            CERTIFIED
          </textPath>
        </text>
        <text className="ppStampText">
          <textPath href="#ppArcBottom" startOffset="50%" textAnchor="middle">
            SHELTER PET
          </textPath>
        </text>
        <g transform="translate(44 44) scale(1.35)" className="ppStampPaw">
          <circle cx="12" cy="15.5" r="5" />
          <circle cx="5" cy="9" r="2.4" />
          <circle cx="9.5" cy="4.8" r="2.4" />
          <circle cx="14.5" cy="4.8" r="2.4" />
          <circle cx="19" cy="9" r="2.4" />
        </g>
      </svg>
    </span>
  );
}

function CardBody({ drawable }: { drawable: boolean }) {
  const attrs = drawable ? ({ drawable: "" } as Record<string, string>) : {};
  return (
    <figure
      {...attrs}
      className="hsPassportCard ppCard"
      aria-labelledby="pp-cap"
      data-pp-card
    >
      <figcaption {...attrs} id="pp-cap" className="ppExampleTag">
        Example PawsPort
      </figcaption>
      <CertifiedStamp drawable={drawable} />
      <div className="hsPassportTop">
        <span className="hsPassportAvatar" aria-hidden="true">
          <PawPrint />
        </span>
        <div>
          <p className="hsPassportName">Biscuit</p>
          <p className="hsPassportSub">Adopted dog, 2 years old</p>
        </div>
      </div>
      <dl className="hsPassportFields">
        <div>
          <dt>Adopted from</dt>
          <dd>Your shelter or rescue</dd>
        </div>
        <div>
          <dt>Adoption</dt>
          <dd>
            <span className="hsStatus">
              <ShieldCheck aria-hidden="true" /> Confirmed by the shelter
            </span>
          </dd>
        </div>
        <div>
          <dt>Stamp</dt>
          <dd>Certified Shelter Pet</dd>
        </div>
        <div>
          <dt>Sharing</dt>
          <dd>Private</dd>
        </div>
      </dl>
      <p className="hsPassportNote">
        Illustration only. Names and details are examples.
      </p>
    </figure>
  );
}

/** Every-device version: CSS only. */
function EverywhereCard({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState(reduced);
  const [light, setLight] = useState({ x: 30, y: 20, rx: 0, ry: 0 });

  useEffect(() => {
    if (reduced || !ref.current) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setPressed(true);
          io.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [reduced]);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = ((e.clientY - r.top) / r.height) * 100;
    setLight({ x, y, rx: (50 - y) / 12, ry: (x - 50) / 12 });
  };

  const style = {
    "--pp-mx": `${light.x}%`,
    "--pp-my": `${light.y}%`,
    "--pp-rx": `${light.rx}deg`,
    "--pp-ry": `${light.ry}deg`,
  } as CSSProperties;

  return (
    <div
      ref={ref}
      className={`ppTilt${pressed ? " is-pressed" : ""}${reduced ? " is-static" : ""}`}
      style={style}
      onPointerMove={onMove}
      onPointerLeave={() => setLight({ x: 30, y: 20, rx: 0, ry: 0 })}
    >
      <CardBody drawable={false} />
    </div>
  );
}

/** Chrome 157+ extra: the same HTML card, drawn with HTML-in-Canvas. */
function CanvasCard({
  reduced,
  canvasRef,
}: {
  reduced: boolean;
  canvasRef: React.RefObject<HicCanvas | null>;
}) {
  const pointer = useRef({ x: -999, y: -999 });
  const pressStart = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d") as HicContext | null;
    const card = canvas.querySelector<HTMLElement>("[data-pp-card]");
    const stamp = canvas.querySelector<HTMLElement>(".ppStamp");
    const tag = canvas.querySelector<HTMLElement>(".ppExampleTag");
    if (!ctx || !card || !stamp || !tag) return;
    const wear = makeInkWear(160);
    let raf = 0;

    const size = () => {
      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.clientWidth;
      const cssH = card.offsetHeight + PAD * 2;
      canvas.style.height = `${cssH}px`;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.requestPaint?.();
    };

    canvas.onpaint = () => {
      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.width / dpr;
      const dx = Math.max(PAD, (cssW - card.offsetWidth) / 2);
      const dy = PAD;
      const cw = card.offsetWidth;
      const ch = card.offsetHeight;
      ctx.reset();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Soft shadow painted by the canvas (CSS box-shadow is off in this mode).
      ctx.save();
      ctx.shadowColor = "rgba(20, 28, 56, 0.16)";
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.roundRect(dx, dy, cw, ch, 24);
      ctx.fill();
      ctx.restore();
      // Explicit CSS-pixel sizes; the transform maps them to device pixels.
      ctx.drawElementImage(card, dx, dy, cw, ch);
      ctx.drawElementImage(tag, dx + tag.offsetLeft, dy + tag.offsetTop, tag.offsetWidth, tag.offsetHeight);

      // Worn ink on the stamp: white speckles only show where there is ink.
      const sx = dx + stamp.offsetLeft;
      const sy = dy + stamp.offsetTop;
      const sw = stamp.offsetWidth;
      ctx.save();
      ctx.translate(sx + sw / 2, sy + sw / 2);
      ctx.rotate((-12 * Math.PI) / 180);
      ctx.drawElementImage(stamp, -sw / 2, -sw / 2, sw, sw);
      ctx.beginPath();
      ctx.arc(0, 0, sw / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(wear, -sw / 2, -sw / 2, sw, sw);
      ctx.restore();

      // One-time stamp press: a soft ink bloom that fades out.
      if (!reduced && pressStart.current !== null) {
        const t = (performance.now() - pressStart.current) / 700;
        if (t < 1) {
          ctx.save();
          ctx.globalAlpha = 0.25 * (1 - t);
          ctx.fillStyle = "#7e3fc9";
          ctx.beginPath();
          ctx.arc(sx + sw / 2, sy + sw / 2, (sw / 2) * (1 + t * 0.35), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          raf = requestAnimationFrame(() => canvas.requestPaint?.());
        } else {
          pressStart.current = null;
        }
      }

      // Light that follows the pointer, clipped to the card.
      if (!reduced && pointer.current.x > -999) {
        const { x, y } = pointer.current;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 240);
        g.addColorStop(0, "rgba(255,255,255,0.55)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(dx, dy, cw, ch, 24);
        ctx.clip();
        ctx.globalCompositeOperation = "soft-light";
        ctx.fillStyle = g;
        ctx.fillRect(dx, dy, cw, ch);
        ctx.restore();
      }
    };

    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    ro.observe(card);
    size();

    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !reduced) {
          pressStart.current = performance.now();
          canvas.requestPaint?.();
          io.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    io.observe(canvas);

    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      canvas.requestPaint?.();
    };
    const leave = () => {
      pointer.current = { x: -999, y: -999 };
      canvas.requestPaint?.();
    };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    return () => {
      ro.disconnect();
      io.disconnect();
      cancelAnimationFrame(raf);
      canvas.onpaint = null;
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
    };
  }, [canvasRef, reduced]);

  const canvasAttrs = { content: "drawable" } as Record<string, string>;
  return (
    <canvas ref={canvasRef} className="ppCanvas" {...canvasAttrs}>
      <CardBody drawable />
    </canvas>
  );
}

export function PawsPortStampCard() {
  const hic = useMemo(supportsHtmlInCanvas, []);
  const [reduced] = useState(prefersReducedMotion);
  const [forceEverywhere, setForceEverywhere] = useState(false);
  const canvasRef = useRef<HicCanvas | null>(null);
  const useCanvas = hic && !forceEverywhere;

  const save = () => {
    canvasRef.current?.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "pawsport-biscuit-example.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, "image/png");
  };

  return (
    <div className="ppStage">
      {useCanvas ? (
        <CanvasCard reduced={reduced} canvasRef={canvasRef} />
      ) : (
        <EverywhereCard reduced={reduced} />
      )}
      <div className="ppDemoBar" role="group" aria-label="Local test controls">
        <p>
          <strong>Local test.</strong>{" "}
          {useCanvas
            ? "Showing the Chrome 157+ HTML-in-Canvas version."
            : hic
              ? "Showing the every-device version (what iPhone visitors see)."
              : "This browser doesn’t support HTML-in-Canvas, so this is the every-device version."}
        </p>
        <div className="ppDemoActions">
          {hic && (
            <button type="button" onClick={() => setForceEverywhere((v) => !v)}>
              {useCanvas ? "Show every-device version" : "Show Chrome extra"}
            </button>
          )}
          <button type="button" onClick={save} disabled={!useCanvas}>
            Save card as image
          </button>
        </div>
      </div>
    </div>
  );
}
