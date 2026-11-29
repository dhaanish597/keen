// `/seance` and `/seance/<sessionId>#t=<token>`: reads the address once, then hands a call to the page.
import { useEffect, useState } from "react";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { SETTINGS_KEY } from "../settings/settings-store.ts";
import { languageFromNavigator } from "./browser-lang.ts";
import { parseSeanceRoute } from "./route.ts";
import { SeancePage } from "./ui/SeancePage.tsx";
import { SeanceStandby } from "./ui/SeanceStandby.tsx";
import { SeanceEnded } from "./ui/SeanceStates.tsx";
/** A first visit follows the browser's language; a stored choice is never overwritten (R10.1). */
function useBrowserLanguage(): void {
  const { update } = useSettings();
  useEffect(() => {
    if (window.localStorage.getItem(SETTINGS_KEY) !== null) return;
    const lang = languageFromNavigator(window.navigator.languages ?? [window.navigator.language]);
    if (lang !== "en") update({ lang });
  }, [update]);
}
export default function SeanceRoute() {
  const [route] = useState(() => parseSeanceRoute(window.location.pathname, window.location.hash));
  useBrowserLanguage();
  if (route.kind === "call") return <SeancePage sessionId={route.sessionId} token={route.token} />;
  return route.kind === "standby" ? <SeanceStandby /> : <SeanceEnded end="expired" />;
}
