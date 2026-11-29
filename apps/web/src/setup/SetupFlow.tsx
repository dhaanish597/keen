import { useI18n } from "../i18n/I18nProvider.tsx";

export function SetupFlow() {
  const { t } = useI18n();
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 p-6">
      <h1 className="text-4xl font-semibold">{t("setup.title")}</h1>
    </main>
  );
}
