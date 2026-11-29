import { lazy, Suspense, useEffect, useState } from "react";
import { fetchHealth, type HealthState } from "./health.ts";
import { I18nProvider } from "./i18n/I18nProvider.tsx";
import { resolveRoute } from "./routes.ts";
import { SettingsProvider, useSettings } from "./settings/SettingsProvider.tsx";
import type { SettingsStore } from "./settings/settings-store.ts";
import { ConsentGate } from "./setup/ConsentScreen.tsx";
import { SetupFlow } from "./setup/SetupFlow.tsx";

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

function Screens() {
  const { settings } = useSettings();
  const route = resolveRoute(window.location.pathname);
  return (
    <I18nProvider lang={settings.lang}>
      {route === "spike" ? (
        <Suspense fallback={null}>
          <SpikePage />
        </Suspense>
      ) : (
        <ConsentGate>{route === "setup" ? <SetupFlow /> : <HealthShell />}</ConsentGate>
      )}
    </I18nProvider>
  );
}

export function App(props: Readonly<{ store?: SettingsStore }>) {
  return (
    <SettingsProvider {...(props.store ? { store: props.store } : {})}>
      <Screens />
    </SettingsProvider>
  );
}
