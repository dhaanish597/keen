// CSP watcher for the Playwright sweep (ops-hardening 1.2, R1.5). Attach it before navigating and
// call `assertNone()` after the route has settled, including after the séance WebSocket opens: a
// blocked connection shows up as a console error that names the Content Security Policy.
// It has no Playwright import, so a unit test can drive it with a fake page.
export type ConsoleMessageLike = Readonly<{ type: () => string; text: () => string }>;
export type PageLike = Readonly<{ on: (event: "console", handler: (message: ConsoleMessageLike) => void) => unknown }>;
export type CspWatch = Readonly<{ violations: () => readonly string[]; assertNone: (route: string) => void }>;

// Chromium: "Refused to connect to ... violates the following Content Security Policy directive".
// WebKit and Firefox name "Content Security Policy" or "Content-Security-Policy" as well.
const CSP_MESSAGE = /content[- ]security[- ]policy/i;

export function isCspMessage(text: string): boolean {
  return CSP_MESSAGE.test(text);
}

export function watchCsp(page: PageLike): CspWatch {
  const seen: string[] = [];
  page.on("console", (message) => {
    const text = message.text();
    if (isCspMessage(text)) seen.push(text.slice(0, 300));
  });
  return {
    violations: () => [...seen],
    assertNone(route: string): void {
      if (seen.length === 0) return;
      throw new Error(`CSP violation on ${route} (${seen.length}): ${seen.join(" | ")}`);
    },
  };
}
