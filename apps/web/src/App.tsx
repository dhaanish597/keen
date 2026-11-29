import { lazy, Suspense, useEffect, useState } from "react";
import { fetchHealth, type HealthState } from "./health.ts";
import { AppProviders } from "./AppProviders.tsx";
import { resolveRoute } from "./routes.ts";
import type { SettingsStore } from "./settings/settings-store.ts";
import { ConsentGate } from "./setup/ConsentScreen.tsx";
import { SetupFlow } from "./setup/SetupFlow.tsx";
import { setupStepFromSearch } from "./setup/steps.ts";

function healthLabel(health: HealthState): string {
  switch (health.status) {
    case "checking":
      return "Checking the line…";
    case "up":
      return `Exchange online (v${health.version})`;
    case "down":
      return `Exchange offline: ${health.reason}`;
  }
}

const SpikePage = lazy(() => import("./spike/SpikePage.tsx"));
const SeanceRoute = lazy(() => import("./seance/SeanceRoute.tsx"));
const PairPage = lazy(() => import("./switchboard/pair/PairPage.tsx").then((m) => ({ default: m.PairPage })));

// Placeholder shell for the base build. Real screens come from the specs.
function HealthShell() {
  const [health, setHealth] = useState<HealthState>({ status: "checking" });

  useEffect(() => {
    let cancelled = false;
    void fetchHealth().then((next) => {
      if (!cancelled) setHealth(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 p-6">
      <h1 className="text-5xl font-semibold tracking-tight">Keen</h1>
      <p className="text-xl text-cloak">The operator is not on the line yet.</p>
      <p role="status" className="text-lg text-lamp">
        {healthLabel(health)}
      </p>
    </main>
  );
}

function SetupRoute() {
  const initialStep = setupStepFromSearch(window.location.search);
  return <SetupFlow {...(initialStep ? { initialStep } : {})} />;
}

function Screens() {
  const route = resolveRoute(window.location.pathname);
  if (route === "spike") {
    return (
      <Suspense fallback={null}>
        <SpikePage />
      </Suspense>
    );
  }
  if (route === "seance" || route === "pair") {
    // Family pages: nothing is listened to here, so they sit outside the consent gate.
    return <Suspense fallback={null}>{route === "seance" ? <SeanceRoute /> : <PairPage />}</Suspense>;
  }
  return <ConsentGate>{route === "setup" ? <SetupRoute /> : <HealthShell />}</ConsentGate>;
}

export function App(props: Readonly<{ store?: SettingsStore }>) {
  return (
    <AppProviders {...(props.store ? { store: props.store } : {})}>
      <Screens />
    </AppProviders>
  );
}
