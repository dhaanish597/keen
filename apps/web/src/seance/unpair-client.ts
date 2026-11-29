// `DELETE /api/guardian/me`: a paired browser removes its own guardian row (and any Telegram chat ID
// on it, which a séance guardian does not have). The key goes in a Bearer header. Only the status
// matters, so no body is read.
export type UnpairOutcome = "removed" | "gone" | "failed";
/** 401 means this guardian is already unpaired (a key counts only while its row exists), so it is done too. */
export async function unpairBrowser(fetchFn: typeof fetch, guardianKey: string): Promise<UnpairOutcome> {
  try {
    const response = await fetchFn("/api/guardian/me", { method: "DELETE", headers: { authorization: `Bearer ${guardianKey}` } });
    if (response.ok) return "removed";
    return response.status === 401 ? "gone" : "failed";
  } catch {
    return "failed";
  }
}
