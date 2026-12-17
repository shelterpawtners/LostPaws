/**
 * Remotion entry for the ShelterCARD loops. Each composition wraps a pure SVG
 * scene, so Remotion Studio previews exactly what scripts/render.tsx renders.
 */
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/700.css";
import "@fontsource/outfit/800.css";
import { useEffect, useState } from "react";
import {
  AbsoluteFill,
  Composition,
  continueRender,
  delayRender,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { SCENES, type SceneDef } from "./scenes";
import { FPS, SIZE } from "./tokens";

function useFonts() {
  const [handle] = useState(() => delayRender("Loading brand fonts"));
  useEffect(() => {
    document.fonts.ready.then(() => continueRender(handle));
  }, [handle]);
}

function make({ Scene }: SceneDef) {
  return function Composed() {
    useFonts();
    const frame = useCurrentFrame();
    return (
      <AbsoluteFill>
        <Scene
          frame={frame}
          markHref={staticFile("brand/sp/sp-A-mark-on-dark.svg")}
        />
      </AbsoluteFill>
    );
  };
}

export function Root() {
  return (
    <>
      {SCENES.map((s) => (
        <Composition
          key={s.id}
          id={s.id}
          component={make(s)}
          durationInFrames={s.frames}
          fps={FPS}
          width={SIZE}
          height={SIZE}
        />
      ))}
    </>
  );
}
