import { lazy, Suspense } from "react";
import { AppProviders } from "./AppProviders.tsx";
import { AppChrome } from "./a11y/AppChrome.tsx";
import { resolveRoute } from "./routes.ts";
import type { SettingsStore } from "./settings/settings-store.ts";
import { ConsentGate } from "./setup/ConsentScreen.tsx";
import { SetupFlow } from "./setup/SetupFlow.tsx";
import { markSetupDone } from "./setup/setup-done.ts";
import { StationRoute } from "./station/StationRoute.tsx";
import { setupStepFromSearch } from "./setup/steps.ts";

// Development only: in a production build `import.meta.env.DEV` is false, so the bundler drops
// the import and no spike chunk ships (privacy audit L2).
const SpikePage = import.meta.env.DEV ? lazy(() => import("./spike/SpikePage.tsx")) : null;
const SettingsPage = lazy(() => import("./settings/SettingsPage.tsx"));
const SeanceRoute = lazy(() => import("./seance/SeanceRoute.tsx"));
const GraveyardPage = lazy(() => import("./graveyard/ui/GraveyardPage.tsx"));
const RehearsalPage = lazy(() => import("./rehearsal/RehearsalPage.tsx"));
const ReplayPage = lazy(() => import("./replay/ui/ReplayPage.tsx"));
const LabPage = lazy(() => import("./lab/LabPage.tsx"));
const PairPage = lazy(() => import("./switchboard/pair/PairPage.tsx").then((m) => ({ default: m.PairPage })));
function finishSetup(): void {
  markSetupDone(window.localStorage);
  window.location.assign("/");
}
function SetupRoute() {
  const initialStep = setupStepFromSearch(window.location.search);
  return <SetupFlow onFinish={finishSetup} {...(initialStep ? { initialStep } : {})} />;
}

function Screens() {
  const route = resolveRoute(window.location.pathname);
  // /spike shows raw, unredacted transcripts and has no consent gate, so it exists only in development (privacy audit L2).
  if (route === "spike" && SpikePage !== null) {
    return (
      <Suspense fallback={null}>
        <SpikePage />
      </Suspense>
    );
  }
  if (route === "settings") {
    // Deleting things must always be reachable, so it sits outside the consent gate: nothing is listened to here.
    return <Suspense fallback={null}><SettingsPage /></Suspense>;
  }
  if (route === "graveyard") {
    // Public page: no microphone and nothing is listened to, so it sits outside the consent gate.
    return <Suspense fallback={null}><GraveyardPage /></Suspense>;
  }
  if (route === "replay") {
    // The judge path: no microphone, no login and no consent gate, so a judge lands in one tap.
    return <Suspense fallback={null}><ReplayPage /></Suspense>;
  }
  if (route === "lab") {
    // Public telemetry: no microphone and nothing is listened to, so no consent gate.
    return <Suspense fallback={null}><LabPage /></Suspense>;
  }
  if (route === "rehearsal") {
    // Practice only: no session, no model, no microphone, so no consent gate either.
    return <Suspense fallback={null}><RehearsalPage /></Suspense>;
  }
  if (route === "seance" || route === "pair") {
    // Family pages: nothing is listened to here, so they sit outside the consent gate.
    return <Suspense fallback={null}>{route === "seance" ? <SeanceRoute /> : <PairPage />}</Suspense>;
  }
  return <ConsentGate>{route === "setup" ? <SetupRoute /> : <StationRoute />}</ConsentGate>;
}

export function App(props: Readonly<{ store?: SettingsStore }>) {
  return (
    <AppProviders {...(props.store ? { store: props.store } : {})}>
      <AppChrome>
        <Screens />
      </AppChrome>
    </AppProviders>
  );
}
