/** مجلدا الصور والملفات في نسخة التدريب. فيهما ما صوّره المتدربون، فيُفرغان مع كل إعادة */
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** مجلد بلا هذه العلامة قد يكون فيه أدلة حقيقية، فلا يُحذف منه شيء */
const MARK = ".training";

/** يُنادى قبل أي حذف: يعلّم المجلد الفارغ، ويرفض ما فيه شيء بلا علامة */
export async function claimFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const inside = await readdir(folder);
  if (inside.includes(MARK)) return;
  if (inside.length > 0) {
    throw new Error(`${folder} is not a training folder. Nothing was deleted`);
  }
  await writeFile(join(folder, MARK), "");
}

/** ما كُتب قبل هذه اللحظة. ما كتبته البيانات الجديدة يبقى */
export async function clearOlder(folder: string, before: Date): Promise<void> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || entry.name === MARK) continue;
    const path = join(entry.parentPath, entry.name);
    if ((await stat(path)).mtime < before) await rm(path);
  }
}
