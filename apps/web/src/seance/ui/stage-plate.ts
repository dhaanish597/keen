import type { Stage } from "@keen/engine";
/** The enamel plate colour of each stage (enamel.css). Stage 0 stays a plain white plate. */
export const STAGE_PLATE: Readonly<Record<Stage, string>> = {
  0: "", 1: "plate-exchange", 2: "plate-teal", 3: "plate-amber", 4: "plate-rust", 5: "plate-danger",
};
