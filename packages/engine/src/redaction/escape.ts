// Makes caller text safe to place inside <transcript> tags in a model prompt. Every & < > is
// escaped, so no closing tag in any case, spacing or entity form can survive. It expects
// text that is already redacted and does not redact.
export function escapeTranscript(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
