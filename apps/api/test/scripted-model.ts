import { assistantWith } from "../src/modules/assistant/assistant.routes.ts";
import type { Reading, Talk } from "../src/modules/assistant/model/language-model.ts";
import type { RawReading } from "../src/modules/assistant/reading-rules.ts";
import { MODULES } from "../src/modules/index.ts";

/** نموذج يقول ما يكتبه الاختبار، ولو كان كذباً أو خارج حدوده */
export function createScriptedModel() {
  const script = {
    talk: async (_: Talk): Promise<string> => "أهلاً",
    read: {} as Partial<RawReading>,
    /** ما وصل إلى المزود كما هو */
    seen: [] as string[],
    /** كلفة كل جواب بجزء من مليون من الدولار */
    cost: 100,
  };
  const model = {
    isRehearsal: false,
    talk: async (talk: Talk, spend: (micros: number) => void) => {
      script.seen.push(JSON.stringify([talk.situation, talk.said]));
      spend(script.cost);
      return script.talk({
        ...talk,
        use: async (name, input) => {
          const answer = await talk.use(name, input);
          script.seen.push(answer);
          return answer;
        },
      });
    },
    read: async <T>({ text, shape }: Reading<T>, spend: (micros: number) => void): Promise<T> => {
      script.seen.push(text);
      spend(script.cost);
      return shape.parse({
        ...{ path: "person", topic: "other", priority: "normal", summary: "ملخص", nextStep: null },
        ...{ reply: null, change: null, ...script.read },
      });
    },
  };
  const modules = MODULES.map((module) =>
    module.name === "assistant" ? assistantWith(() => model) : module,
  );
  return { script, modules };
}
