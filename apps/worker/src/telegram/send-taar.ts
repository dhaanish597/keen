// Builds and sends one taar over Telegram. The séance link carries a guardian token in the URL
// fragment, so it never reaches a server log; the button callback names the session and guardian.
import { signToken } from "../signing/tokens.ts";
import type { RoomMeta } from "../room/state.ts";
import type { TelegramClient } from "./client.ts";
import { callbackDataFor, renderTaar } from "./taar.ts";
import type { Lang } from "@keen/engine";
import type { AlertStage } from "@keen/engine/switchboard";
export type TaarJob = Readonly<{ gid: string; chatId: number; alertId: string; stage: AlertStage; lang: Lang }>;
export async function sendTaar(client: TelegramClient, key: string, meta: RoomMeta, job: TaarJob): Promise<boolean> {
  const token = await signToken(
    { sessionId: meta.sessionId, stationId: meta.stationId, role: "guardian", gid: job.gid, exp: Math.floor(meta.expiresAt / 1000) },
    key,
  );
  const taar = renderTaar({
    nickname: meta.nickname, stage: job.stage, lang: job.lang,
    seanceUrl: `${meta.origin}/seance/${meta.sessionId}#t=${token}`,
    callbackData: callbackDataFor(meta.sessionId, job.gid),
  });
  return (await client.sendMessage(job.chatId, taar.text, taar.reply_markup)).ok;
}
