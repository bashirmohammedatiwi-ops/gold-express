/** نموذج Claude عبر مكتبته الرسمية */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import {
  type LanguageModel,
  ModelFailed,
  type Reading,
  type Spend,
  type Talk,
  type Tool,
} from "./language-model.ts";

const MODEL = "claude-haiku-5-5";
/** دولار لكل مليون رمز. لما يقل عن مئة ألف رمز في الطلب، ولا نقترب منها */
const PRICES = { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 };
/** تكفي التفكير والجواب معاً. من تجاوزها أطال فيما لا يلزم */
const MOST_TOKENS = 4096;
/** البحث، ثم عرض الشحنة، ثم البطاقة، ومرة للتصحيح */
const MOST_ROUNDS = 6;

export class ClaudeModel implements LanguageModel {
  readonly isRehearsal = false;
  readonly #client: Anthropic;

  constructor(apiKey: string) {
    // المهلة قصيرة والنموذج العادي ينتظر، فإعادة واحدة تكفي
    this.#client = new Anthropic({ apiKey, maxRetries: 1 });
  }

  async talk({ rules, situation, said, tools, use, signal }: Talk, spend: Spend): Promise<string> {
    const messages = said.map(
      ({ isMine, text }): Anthropic.MessageParam => ({
        role: isMine ? "user" : "assistant",
        content: text,
      }),
    );
    const request = {
      model: MODEL,
      max_tokens: MOST_TOKENS,
      output_config: { effort: "low" as const },
      system: systemOf(rules, situation),
      tools: tools.map(toolOf),
      messages,
    };
    for (let round = 0; round < MOST_ROUNDS; round++) {
      const answer = await this.#client.messages.create(request, { signal });
      spend(costOf(answer.usage));
      if (answer.stop_reason === "end_turn") return textOf(answer);
      if (answer.stop_reason !== "tool_use")
        throw new ModelFailed(`stopped: ${answer.stop_reason}`);
      messages.push({ role: "assistant", content: answer.content });
      messages.push({ role: "user", content: await resultsOf(answer, use) });
    }
    throw new ModelFailed("too many rounds");
  }

  async read<T>({ rules, text, shape, signal }: Reading<T>, spend: Spend): Promise<T> {
    const answer = await this.#client.messages.parse(
      {
        model: MODEL,
        max_tokens: MOST_TOKENS,
        output_config: { effort: "low", format: zodOutputFormat(shape) },
        system: systemOf(rules),
        messages: [{ role: "user", content: text }],
      },
      { signal },
    );
    spend(costOf(answer.usage));
    if (answer.stop_reason !== "end_turn" || answer.parsed_output === null) {
      throw new ModelFailed(`unreadable: ${answer.stop_reason}`);
    }
    return answer.parsed_output;
  }
}

const systemOf = (rules: string, situation?: string): Anthropic.TextBlockParam[] => [
  { type: "text", text: rules, cache_control: { type: "ephemeral" } },
  ...(situation ? [{ type: "text" as const, text: situation }] : []),
];

const toolOf = ({ name, about, input }: Tool): Anthropic.Tool => ({
  name,
  description: about,
  input_schema: z.toJSONSchema(input) as Anthropic.Tool.InputSchema,
  strict: true,
});

/** كل نتائج الجولة في رسالة واحدة، كما يطلب المزود */
const resultsOf = (
  { content }: Anthropic.Message,
  use: Talk["use"],
): Promise<Anthropic.ToolResultBlockParam[]> =>
  Promise.all(
    content
      .filter((block) => block.type === "tool_use")
      .map(async ({ id, name, input }) => ({
        type: "tool_result" as const,
        tool_use_id: id,
        content: await use(name, input),
      })),
  );

function textOf({ content }: Anthropic.Message): string {
  const text = content
    .flatMap((block) => (block.type === "text" ? block.text : []))
    .join("\n")
    .trim();
  if (!text) throw new ModelFailed("said nothing");
  return text;
}

/** سعر المليون بالدولار هو سعر الرمز الواحد بجزء من المليون منه */
const costOf = (usage: Anthropic.Usage): number =>
  Math.ceil(
    usage.input_tokens * PRICES.input +
      usage.output_tokens * PRICES.output +
      (usage.cache_read_input_tokens ?? 0) * PRICES.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * PRICES.cacheWrite,
  );
