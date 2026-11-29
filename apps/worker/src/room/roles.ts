// Who may send what (R9.1), and parsing of one raw socket message (R9.3).
import { ClientMessageSchema, MESSAGE_MAX_BYTES } from "@keen/engine/switchboard";
import type { ClientMessage, RoomErrorCode } from "@keen/engine/switchboard";
import type { Role } from "./state.ts";
type MessageType = ClientMessage["type"];
export const ALLOWED: Readonly<Record<Role, ReadonlySet<MessageType>>> = {
  station: new Set<MessageType>(["utterance", "verdict", "alert", "ack", "end_session"]),
  guardian: new Set<MessageType>(["hangup_request", "ack"]),
};
export type Parsed =
  | Readonly<{ ok: true; message: ClientMessage }>
  | Readonly<{ ok: false; code: RoomErrorCode }>;
const encoder = new TextEncoder();
export function parseClientMessage(raw: string, role: Role): Parsed {
  if (encoder.encode(raw).length > MESSAGE_MAX_BYTES) return { ok: false, code: "too_large" };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, code: "bad_message" };
  }
  const parsed = ClientMessageSchema.safeParse(json);
  if (!parsed.success) return { ok: false, code: "bad_message" };
  if (!ALLOWED[role].has(parsed.data.type)) return { ok: false, code: "not_allowed" };
  return { ok: true, message: parsed.data };
}
