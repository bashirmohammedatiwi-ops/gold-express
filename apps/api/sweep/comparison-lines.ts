interface Sample {
  statusCode: number;
  body: string;
  id: string;
}

/** لا نستبدل رقماً في نصين متطابقين. قد يوافق رقم الجلسة رقم الرحلة مصادفةً.
 * يبقى رمز الاستجابة جزءاً من المقارنة، وفحص محتوى كل جواب مستقل عنها. */
export function comparisonLines(a: Sample, b: Sample): [string, string] {
  const sameBody = a.body === b.body;
  const line = ({ statusCode, body, id }: Sample) =>
    `${statusCode} ${sameBody ? body : plainOf(body, id)}`;
  return [line(a), line(b)];
}

/** ما يختلف بين جوابين متشابهين: الرقم المطلوب نفسه، والوقت، ورقم الملف الجديد */
const plainOf = (body: string, id: string): string =>
  body
    .replace(new RegExp(`(?<=[:["/ ])${id}(?=[,}\\]"/?])`, "g"), "#")
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z|\d\d?:\d\d/g, "@")
    .replace(/"fileId":\d+|00000000-0000-4000-8000-\d{12}/g, "");
