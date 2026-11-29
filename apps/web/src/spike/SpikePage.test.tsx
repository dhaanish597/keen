import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SpikePage from "./SpikePage.tsx";

class FakeRecognition extends EventTarget {
  static instances: FakeRecognition[] = [];
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart = null;
  onend: ((ev: Event) => void) | null = null;
  onerror: ((ev: SpeechRecognitionErrorEvent) => void) | null = null;
  onresult: ((ev: SpeechRecognitionEvent) => void) | null = null;
  starts = 0;
  aborts = 0;
  constructor() {
    super();
    FakeRecognition.instances.push(this);
  }
  start(): void {
    this.starts += 1;
  }
  stop(): void {}
  abort(): void {
    this.aborts += 1;
  }
  final(text: string): void {
    const result = Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal: true });
    this.onresult?.({ resultIndex: 0, results: [result] } as unknown as SpeechRecognitionEvent);
  }
}

const utterances: { onend: (() => void) | null; text: string }[] = [];

function stubBrowser(fetchSpy: ReturnType<typeof vi.fn>): void {
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      onend: (() => void) | null = null;
      onerror = null;
      lang = "";
      voice = null;
      text: string;
      constructor(text: string) {
        this.text = text;
        utterances.push(this);
      }
    },
  );
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: {
      speaking: false,
      getVoices: () => [{ name: "Veena", lang: "en_IN", localService: true }],
      speak: vi.fn(),
      cancel: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });
}

let fetchSpy: ReturnType<typeof vi.fn>;
const rec = (): FakeRecognition => FakeRecognition.instances[0] as FakeRecognition;

beforeEach(() => {
  FakeRecognition.instances = [];
  utterances.length = 0;
  fetchSpy = vi.fn();
  stubBrowser(fetchSpy);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, "speechSynthesis");
});

describe("SpikePage", () => {
  it("offers the controls, states that nothing is sent, and makes no requests", () => {
    render(<SpikePage />);
    expect(screen.getByRole("button", { name: "Start listening" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Stop listening" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Speak cut-in" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Play intrusion tone" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Copy log" })).toBeDefined();
    expect(screen.getByText(/Nothing is sent by this page/)).toBeDefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("starts recognition in the chosen language and logs a final once, dropping a repeat", () => {
    render(<SpikePage />);
    fireEvent.change(screen.getByLabelText("Language"), { target: { value: "hi-IN" } });
    fireEvent.click(screen.getByRole("button", { name: "Start listening" }));
    expect(rec().lang).toBe("hi-IN");
    act(() => rec().final("tum kaun ho"));
    act(() => rec().final("Tum kaun ho."));
    expect(screen.getAllByText(/FINAL conf 0.90: tum kaun ho/)).toHaveLength(1);
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Repeated finals dropped: 1")).toBeDefined();
  });

  it("with pause ON, aborts recognition before speaking and resumes after the utterance ends", () => {
    render(<SpikePage />);
    fireEvent.click(screen.getByRole("button", { name: "Start listening" }));
    fireEvent.click(screen.getByRole("button", { name: "Speak cut-in" }));
    expect(rec().aborts).toBe(1);
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Voice used: Veena (en_IN, on-device)")).toBeDefined();
    act(() => {
      rec().onend?.(new Event("end"));
      utterances[0]?.onend?.();
    });
    expect(rec().starts).toBe(2);
    expect(utterances[0]?.text).toContain("This is Keen, the operator.");
  });

  it("with pause OFF, keeps listening and flags a final captured while speaking", () => {
    render(<SpikePage />);
    fireEvent.click(screen.getByRole("switch", { name: "Pause recognition while speaking" }));
    fireEvent.click(screen.getByRole("button", { name: "Start listening" }));
    fireEvent.click(screen.getByRole("button", { name: "Speak cut-in" }));
    expect(rec().aborts).toBe(0);
    act(() => rec().final("hello there friend"));
    expect(screen.getByText(/possible self-echo: captured while speaking/)).toBeDefined();
  });

  it("keeps checklist ticks in localStorage only", () => {
    render(<SpikePage />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Ran 5 minutes with auto-restart" }));
    expect(localStorage.getItem("keen.spike.checklist")).toContain('"fiveMinutes":true');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
