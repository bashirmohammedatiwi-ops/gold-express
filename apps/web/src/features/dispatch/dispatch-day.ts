import { addDays, dueWorkDay, nextWorkDay, type WorkRulesView } from "@dahab/shared";
import { formatDate, isoDate } from "@/lib/format";

/** قبل الظهر يوزع المشرف ليومه، وبعده للغد */
const NOON = 12;
const hourInBaghdad = () => (new Date().getUTCHours() + 3) % 24;

export function defaultDay({ daysOff, holidays }: WorkRulesView): string {
  const calendar = { daysOff, holidays: holidays.map(({ day }) => day) };
  const today = isoDate();
  return hourInBaghdad() < NOON ? dueWorkDay(today, calendar) : nextWorkDay(today, calendar);
}

export const dayName = (day: string): string => {
  const today = isoDate();
  if (day === today) return "اليوم";
  return day === addDays(today, 1) ? "الغد" : formatDate(day);
};
