// Shapes of provider responses, parsed at the boundary. Anything else is a `bad_shape`.
import { z } from "zod";
export const GroqChatSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
});
