// `/seance` and `/seance/<sessionId>#t=<token>`: reads the address once, then hands a call to the page.
import { useState } from "react";
import { parseSeanceRoute } from "./route.ts";
import { SeancePage } from "./ui/SeancePage.tsx";
export default function SeanceRoute() {
  const [route] = useState(() => parseSeanceRoute(window.location.pathname, window.location.hash));
  if (route.kind === "call") return <SeancePage sessionId={route.sessionId} token={route.token} />;
  return null;
}
