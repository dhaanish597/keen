// The station's own credential, under `keen.station`. Setup (live-station) writes it; the switchboard
// reads it. It lives in one module so the guardian store can be checked against it: the two roles
// never share a key.
export {
  STATION_KEY, StoredStationSchema, clearStation, loadStation, saveStation,
} from "../setup/stations-client.ts";
export type { StoredStation } from "../setup/stations-client.ts";
