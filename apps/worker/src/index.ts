import { createApp } from "./app.ts";

export { SessionRoom } from "./session-room.ts";

const app = createApp();

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
