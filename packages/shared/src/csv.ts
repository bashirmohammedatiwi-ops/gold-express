/** ملف CSV يصير أسطراً من النصوص. يقرؤه السيرفر حين يُرفع، والمتصفح حين لا يحتاج رفعه */

/** الفاصل يختلف بلغة الجهاز. الذي يتكرر أكثر في أول سطر هو الفاصل */
function separatorOf(text: string): string {
  const [first = ""] = text.split("\n", 1);
  const count = (separator: string) => first.split(separator).length;
  return [",", ";", "\t"].reduce((best, next) => (count(next) > count(best) ? next : best));
}

/** داخل علامتي اقتباس قد يأتي الفاصل وسطر جديد، والعلامة نفسها مكررة */
export function readCsv(text: string): string[][] {
  const separator = separatorOf(text);
  const cell = new RegExp(
    `(?:"((?:[^"]|"")*)"|(?!")([^${separator}\\n]*))(${separator}|\\n|$)`,
    "gy",
  );
  const lines: string[][] = [[]];
  const plain = text.replace(/\r\n?/g, "\n");
  for (let isMore = true; isMore; ) {
    const found = cell.exec(plain);
    if (!found) throw new Error("a quote is not closed");
    const [, quoted, bare = "", end] = found;
    lines.at(-1)?.push(quoted?.replaceAll('""', '"') ?? bare);
    if (end === "\n") lines.push([]);
    isMore = end !== "";
  }
  return lines;
}
