/** كل عدّ بفئاته، عمود لكل من عدّ */
import { type CashCount, NOTES } from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";

interface NoteRow {
  note: number;
  counts: number[];
}
export const countsSheet = (title: string, counts: readonly CashCount[]) =>
  sheet<NoteRow>(
    title,
    [
      { label: "الفئة", kind: "number", value: ({ note }) => note },
      ...counts.map(
        ({ countedByName }, index): Column<NoteRow> => ({
          label: `العدّ ${index + 1}، ${countedByName}`,
          kind: "number",
          width: 26,
          value: ({ counts: of }) => of[index] ?? 0,
        }),
      ),
    ],
    NOTES.map((note) => ({ note, counts: counts.map(({ notes }) => notes[`${note}`] ?? 0) })),
  );
