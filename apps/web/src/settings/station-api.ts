// `DELETE /api/stations/me`: the Worker removes the station row and its guardians and pairing codes.
// Only the status matters, so no body is read.
export type RemoveOutcome = "removed" | "gone" | "failed";
/**
 * 200 means removed. 401 means the credential no longer works, which is how a station that is
 * already gone answers (a credential counts only while its row exists), so it counts as done.
 */
export async function removeStationOnServer(fetchFn: typeof fetch, credential: string): Promise<RemoveOutcome> {
  try {
    const response = await fetchFn("/api/stations/me", { method: "DELETE", headers: { authorization: `Bearer ${credential}` } });
    if (response.ok) return "removed";
    return response.status === 401 ? "gone" : "failed";
  } catch {
    return "failed";
  }
}
