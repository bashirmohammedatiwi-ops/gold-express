/** قطع الدليل: ما ترسمه الصفحة ونسخة Markdown، وكيف تُكتب بلغتين */
import type { Both, GuideLanguage } from "./routes.ts";

export type GuideBlock =
  | { kind: "text"; text: string }
  | { kind: "link"; label: string; url: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; examples: { label: string; code: string }[] };
export interface GuideSection {
  id: string;
  title: string;
  blocks: GuideBlock[];
}

/** المفاتيح أسماء ثابتة، والقيمة شرحها */
const rowsOf = (texts: Record<string, Both>, language: GuideLanguage): string[][] =>
  Object.entries(texts).map(([code, text]) => [code, text[language]]);

/** يكتب القطعة بلغة القارئ */
export function writerFor(language: GuideLanguage) {
  const say = (ar: string, en: string): string => (language === "ar" ? ar : en);
  const text = (ar: string, en: string): GuideBlock => ({ kind: "text", text: say(ar, en) });
  const list = (...items: [ar: string, en: string][]): GuideBlock => ({
    kind: "list",
    items: items.map(([ar, en]) => say(ar, en)),
  });
  const codes = (texts: Record<string, Both>): GuideBlock => ({
    kind: "table",
    head: [say("الرمز", "Code"), say("معناه", "Meaning")],
    rows: rowsOf(texts, language),
  });

  return { say, text, list, codes };
}
export type GuideWriter = ReturnType<typeof writerFor>;

const cell = (text: string) => text.replaceAll("|", "\\|");
const line = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;
export function blockText(block: GuideBlock): string {
  switch (block.kind) {
    case "text":
      return block.text;
    case "link":
      return `[${block.label}](${block.url})`;
    case "list":
      return block.items.map((item) => `- ${item}`).join("\n");
    case "table":
      return [block.head, block.head.map(() => "---"), ...block.rows].map(line).join("\n");
    case "code":
      return block.examples
        .map(({ label, code }) => `**${label}**\n\n\`\`\`${label.toLowerCase()}\n${code}\`\`\``)
        .join("\n\n");
  }
}
