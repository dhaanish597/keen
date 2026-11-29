// Shapes of provider responses, parsed at the boundary. Anything else is a `bad_shape`.
import { z } from "zod";
export const GroqChatSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
});
// Confirmed live for @cf/openai/gpt-oss-20b (D39): an OpenAI chat.completion object. The answer is
// message.content; reasoning_content is not the answer and is never read.
export const WorkersAiOutputSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});
