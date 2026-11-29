// INTERNAL SPIKE, deleted after the go/no-go: plain English strings are allowed here
// because i18n locale files do not exist yet. Do not copy this pattern into product code.
import { ChecklistPanel } from "./ChecklistPanel.tsx";
import { CutInPanel } from "./CutInPanel.tsx";
import { EnvPanel } from "./EnvPanel.tsx";
import { ListenPanel } from "./ListenPanel.tsx";
import { LogPanel } from "./LogPanel.tsx";
import { useSpikeSession } from "./useSpikeSession.ts";

export default function SpikePage() {
  const s = useSpikeSession();
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-4">
      <h1 className="text-3xl font-semibold">Keen listening spike</h1>
      <p className="text-base text-cloak">
        Nothing is sent by this page. Chrome&apos;s own speech service hears the mic; no audio is stored.
      </p>
      <ListenPanel
        lang={s.lang}
        onLang={s.setLang}
        view={s.recognition.view}
        supported={s.recognition.supported}
        onStart={() => s.recognition.start(s.lang)}
        onStop={s.recognition.stop}
      />
      <CutInPanel
        lang={s.lang}
        pauseWhileSpeaking={s.pauseWhileSpeaking}
        onPause={s.setPauseWhileSpeaking}
        speaking={s.cutIn.speaking}
        voiceUsed={s.cutIn.voiceUsed}
        voiceNames={s.voiceNames}
        onSpeak={s.cutIn.speak}
        onTone={s.playTone}
      />
      <EnvPanel recognitionSupported={s.recognition.supported} wakeLock={s.wakeLock} />
      <ChecklistPanel checklist={s.checklist} />
      <LogPanel entries={s.log.entries} copyStatus={s.copyLog.status} onCopy={() => void s.copyLog.copy()} />
    </main>
  );
}
