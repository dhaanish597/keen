import { DurableObject } from "cloudflare:workers";

// One room per live call: the station and its guardians connect here.
// Behaviour (roles, signed tokens, typed messages, hibernation, 60-minute
// alarm) is defined by the guardian-switchboard spec. The class exists now
// because the SQLite migration in wrangler.jsonc must name it.
export class SessionRoom extends DurableObject<Env> {
  override async fetch(): Promise<Response> {
    return new Response("Session room not implemented yet", { status: 501 });
  }
}
