/** كل عدّ بفئاته، عمود لكل من عدّ */
import { type CashCount, NOTES, type OldSystemCount } from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";

interface NoteRow {
  note: number;
  counts: number[];
}
/** في فرع يعمل بنظامين: هل عُدّ نقد القديم معه */
const besideOld = (old: OldSystemCount | null): string => {
  if (old === null) return "";
  return old.isCounted ? ` (عُدّ القديم أمام ${old.witnessName})` : " (لم يُعدّ القديم معه)";
};

export const countsSheet = (title: string, counts: readonly CashCount[]) =>
  sheet<NoteRow>(
    title,
    [
      { label: "الفئة", kind: "number", value: ({ note }) => note },
      ...counts.map(
        ({ countedByName, oldSystem }, index): Column<NoteRow> => ({
          label: `العدّ ${index + 1}، ${countedByName}${besideOld(oldSystem)}`,
          kind: "number",
          width: 26,
          value: ({ counts: of }) => of[index] ?? 0,
        }),
      ),
    ],
    NOTES.map((note) => ({ note, counts: counts.map(({ notes }) => notes[`${note}`] ?? 0) })),
  );
