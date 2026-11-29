import { useEffect, useState, type CSSProperties } from "react";
import type { Atmosphere as AtmosphereSpec, Layer } from "../core/atmosphere.ts";
import "../seance.css";
type Props = Readonly<{ atmosphere: AtmosphereSpec }>;
function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => document.visibilityState === "hidden");
  useEffect(() => {
    const onChange = (): void => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return hidden;
}
const styleOf = (layer: Layer): CSSProperties => ({ opacity: layer.opacity, animationDuration: `${layer.loopS}s` });
/**
 * Ambient layers behind the text plates (paper grain, scorched edge): faint, slow, and only as `atmosphereFor` allows (P40). They
 * are decoration (aria-hidden, no pointer events, no sound) and stop while the page is hidden.
 */
export function Atmosphere({ atmosphere }: Props) {
  const hidden = usePageHidden();
  const { grain, vignette, fog } = atmosphere;
  return (
    <div aria-hidden="true" data-paused={hidden} className="seance-backdrop pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {grain === null ? null : <div data-layer="grain" className="seance-grain absolute inset-0" style={styleOf(grain)} />}
      {vignette === null ? null : <div data-layer="vignette" className="seance-vignette absolute inset-0" style={styleOf(vignette)} />}
      {fog === null ? null : <div data-layer="fog" className="seance-scorch absolute inset-0" style={styleOf(fog)} />}
    </div>
  );
}
