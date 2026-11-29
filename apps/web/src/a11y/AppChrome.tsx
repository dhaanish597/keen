import type { ReactNode } from "react";
import { resolveRoute } from "../routes.ts";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { Announcer } from "./Announcer.tsx";
import { AppChromeHeader } from "./AppChromeHeader.tsx";
import { useFallbackLangMarks } from "./fallback-lang.ts";
import { useFooterClearance } from "./focus-return.ts";
import { ScreenTools } from "./ScreenTools.tsx";
import { SkipLink } from "./SkipLink.tsx";
/** The séance has its own menu with the same two switches, and Settings has its own; the consent screen has its own language choice. */
function showTools(route: ReturnType<typeof resolveRoute>, consented: boolean): boolean {
  if (route === "seance" || route === "spike" || route === "settings") return false;
  if (route === "station" || route === "setup") return consented;
  return true;
}
/**
 * What every route shares: the skip link first, the one polite live region, the bright header bar, the
 * screen, then language and calm mode (R1.2, R4.5, R6.1, R8.1).
 */
export function AppChrome({ children }: Readonly<{ children: ReactNode }>) {
  const { settings } = useSettings();
  useFooterClearance();
  useFallbackLangMarks();
  const route = resolveRoute(window.location.pathname);
  return (
    <>
      <SkipLink />
      <Announcer />
      <AppChromeHeader route={route} />
      {children}
      {showTools(route, settings.consent !== null) ? <ScreenTools /> : null}
    </>
  );
}
