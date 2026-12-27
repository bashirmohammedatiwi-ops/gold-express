import type { Config } from "../../../config.ts";
import { ClaudeModel } from "./claude-model.ts";
import type { LanguageModel } from "./language-model.ts";
import { RehearsalModel } from "./rehearsal-model.ts";

/** null إذا لم يوصل السيرفر بنموذج. النموذج العادي يعمل دائماً */
export function languageModelFor({
  ASSISTANT,
  ASSISTANT_KEY,
}: Pick<Config, "ASSISTANT" | "ASSISTANT_KEY">): LanguageModel | null {
  if (ASSISTANT === "rehearsal") return new RehearsalModel();
  return ASSISTANT === "claude" && ASSISTANT_KEY ? new ClaudeModel(ASSISTANT_KEY) : null;
}
