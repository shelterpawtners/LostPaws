import { useEffect, useId, useMemo, useRef } from "react";
import {
  SP_GEOMETRY as G,
  SP_STOPS,
  type GradientStop,
} from "./brand-geometry";

/*
 * Typed React port of the studio's sp-depth.js ("dimensional sway"). The mark
 * becomes a small diorama: the house frame and the paw-face are extruded
 * planes with the eyes floating in front, so a slow turntable sway gives real
 * parallax. No globals, no injected <style> (see primitives.css), Web
 * Animations only. Under prefers-reduced-motion it holds a static angled pose.
 */

const DURATION = 7000;
const TILT_X = 9;
const STROKE = G.stroke;

type Vec = { x1: number; y1: number; x2: number; y2: number };

const gradient = (id: string, v: Vec, stops: readonly GradientStop[]) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${v.x1}" y1="${v.y1}" x2="${v.x2}" y2="${v.y2}">` +
  stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("") +
  "</linearGradient>";
const svg = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 850" aria-hidden="true" focusable="false">${inner}</svg>`;
const house = (stroke: string) =>
  `<g fill="none" stroke="${stroke}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">` +
  [G.house.roof, G.house.chimney, G.house.wallL, G.house.wallR]
    .map((d) => `<path d="${d}"/>`)
    .join("") +
  "</g>";
const paw = (fill: string) =>
  `<g fill="${fill}"><path d="${G.toes.join(" ")}"/><path fill-rule="evenodd" d="${G.pad} ${G.heart}"/><path d="${G.tongue}"/></g>`;

type Layer = { z: number; html: string; extruded?: boolean; sheen?: boolean };

function buildLayers(p: string): Layer[] {
  const dark = SP_STOPS.dark;
  const layers: Layer[] = [];
  for (let i = 12; i >= 1; i--)
    layers.push({
      z: -i * 2.2,
      html: svg(house(i === 12 ? "#0B1022" : `url(#${p}s)`)),
      extruded: true,
    });
  layers.push({
    z: 0,
    html: svg(
      `<defs>${gradient(`${p}h`, G.houseGradVec, dark.house)}</defs>${house(`url(#${p}h)`)}`,
    ),
  });
  for (let j = 10; j >= 1; j--)
    layers.push({
      z: 40 - j * 2.2,
      html: svg(paw(j === 10 ? "#0A1020" : `url(#${p}s)`)),
      extruded: true,
    });
  layers.push({
    z: 40,
    html: svg(
      `<defs>${gradient(`${p}w`, G.pawGradVec, dark.paw)}</defs>${paw(`url(#${p}w)`)}` +
        `<g fill="${dark.whisker}">${G.whiskers.map((d) => `<path d="${d}"/>`).join("")}</g>`,
    ),
  });
  layers.push({
    z: 52,
    html: svg(
      `<g fill="${G.palette.ink}"><path d="${G.eyes.L}"/><path d="${G.eyes.R}"/></g>` +
        `<g fill="${G.palette.catchlight}"><path d="${G.highlights.L}"/><path d="${G.highlights.R}"/></g>`,
    ),
  });
  layers.push({
    z: 53,
    sheen: true,
    html: svg(
      `<defs><linearGradient id="${p}sh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
        `<mask id="${p}m" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="850">${house("#fff")}${paw("#fff")}</mask></defs>` +
        `<g mask="url(#${p}m)"><rect class="sp-depth__sheen" x="-260" y="-100" width="220" height="1100" fill="url(#${p}sh)" transform="rotate(18 500 425)"/></g>`,
    ),
  });
  return layers;
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

export function BrandDepth({
  intensity = 1,
  label = "ShelterPawtners",
  className,
}: {
  intensity?: number;
  /** Accessible name; pass an empty string when the mark is decorative. */
  label?: string;
  className?: string;
}) {
  const prefix = `spd${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const layers = useMemo(() => buildLayers(prefix), [prefix]);
  const rig = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rigEl = rig.current;
    const shadowEl = shadow.current;
    const sheenEl =
      host.current?.querySelector<SVGRectElement>(".sp-depth__sheen");
    if (!rigEl || !shadowEl) return;
    if (prefersReducedMotion() || typeof rigEl.animate !== "function") {
      rigEl.style.transform = `rotateX(${TILT_X}deg) rotateY(-14deg)`;
      return;
    }
    const amplitude = 30 * intensity;
    const timing: KeyframeAnimationOptions = {
      duration: DURATION,
      iterations: Infinity,
      direction: "alternate",
      easing: "cubic-bezier(.45,.05,.55,.95)",
    };
    const animations = [
      rigEl.animate(
        [
          { transform: `rotateX(${TILT_X}deg) rotateY(${-amplitude}deg)` },
          { transform: `rotateX(${TILT_X * 0.4}deg) rotateY(${amplitude}deg)` },
        ],
        timing,
      ),
      shadowEl.animate(
        [
          { transform: "translateX(6%) scaleX(.86)", opacity: 0.55 },
          { transform: "translateX(-6%) scaleX(.86)", opacity: 0.55 },
        ],
        timing,
      ),
      ...(sheenEl
        ? [
            sheenEl.animate(
              [
                { transform: "translateX(0px)" },
                { transform: "translateX(1500px)" },
              ],
              timing,
            ),
          ]
        : []),
    ];
    return () => animations.forEach((animation) => animation.cancel());
  }, [intensity]);

  return (
    <div
      ref={host}
      className={["sp-depth", className].filter(Boolean).join(" ")}
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <svg
        width="0"
        height="0"
        style={{ position: "absolute" }}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={`${prefix}s`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2C2468" />
            <stop offset=".5" stopColor="#173A62" />
            <stop offset="1" stopColor="#0E4A4C" />
          </linearGradient>
        </defs>
      </svg>
      <div className="sp-depth__scene">
        <div className="sp-depth__shadow" ref={shadow} />
        <div className="sp-depth__rig" ref={rig}>
          {layers.map((layer, index) => (
            <div
              key={index}
              className={[
                "sp-depth__layer",
                layer.extruded && "sp-depth__layer--ex",
              ]
                .filter(Boolean)
                .join(" ")}
              style={{ ["--z" as string]: layer.z }}
              // Static markup generated above from the brand geometry constants; no user input.
              dangerouslySetInnerHTML={{ __html: layer.html }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
