import { Easing, interpolate } from "remotion";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** 0 to 1 between two frames, eased. */
export function ramp(
  frame: number,
  from: number,
  to: number,
  easing: (t: number) => number = Easing.bezier(0.22, 1, 0.36, 1),
) {
  return interpolate(frame, [from, to], [0, 1], { ...clamp, easing });
}

/** Map a frame through keyframes with clamped ends. */
export function keys(frame: number, input: number[], output: number[]) {
  return interpolate(frame, input, output, clamp);
}

export const springy = Easing.bezier(0.34, 1.56, 0.64, 1);
export const settle = Easing.bezier(0.22, 1, 0.36, 1);
export const inOut = Easing.bezier(0.65, 0, 0.35, 1);

/**
 * A flat stand-in for a 3D turn about the vertical axis: scaleX follows the
 * cosine and a small vertical skew gives the near edge some perspective.
 * Returns an SVG matrix that keeps the line x = cx fixed.
 */
export function turnY(deg: number, cx: number, depth = 0.18) {
  const r = (deg * Math.PI) / 180;
  const sx = Math.cos(r);
  const ky = Math.sin(r) * depth;
  // translate(cx, 0) * [sx 0; ky 1] * translate(-cx, 0)
  return `matrix(${sx} ${ky} 0 1 ${cx - sx * cx} ${-ky * cx})`;
}
