// Has this device been through setup? `/` opens setup first until it has. A registered station
// counts too: someone who set up on an earlier build is not asked again.
import { loadStation } from "./stations-client.ts";
export const SETUP_DONE_KEY = "keen.setup.done";
export function isSetupDone(storage: Storage): boolean {
  try {
    return storage.getItem(SETUP_DONE_KEY) === "1" || loadStation(storage) !== null;
  } catch {
    return false;
  }
}
export function markSetupDone(storage: Storage): void {
  try {
    storage.setItem(SETUP_DONE_KEY, "1");
  } catch {
    // Storage refused: setup is offered again next time.
  }
}
