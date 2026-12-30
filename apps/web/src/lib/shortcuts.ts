import { useEffect, useRef } from "react";

/** ما يعمل في كل موقع عندنا */
export const SAVE_SHORTCUTS = [
  { keys: ["؟"], does: "شرح الشاشة التي أمامك" },
  { keys: ["Ctrl", "Enter"], does: "يضغط زر الحفظ من أي حقل" },
  { keys: ["Esc"], does: "يغلق النافذة، ويسأل عما لم يُحفظ" },
] as const;
/** ما يُعرض منها في شرح كل شاشة. لا يُضاف اختصار بلا سطر هنا */
export const SHORTCUTS = [
  { keys: ["Ctrl", "K"], does: "تفتح أي شاشة باسمها" },
  { keys: ["/"], does: "تبحث عن شحنة أو تاجر" },
  { keys: ["Alt", "P"], does: "تضيف نتيجة البحث للمفضلة أو تزيلها" },
  { keys: ["Alt", "↑ / ↓"], does: "تنقل الشاشة في وضع ترتيب المفضلة" },
  ...SAVE_SHORTCUTS,
] as const;

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** النافذة المفتوحة تأخذ لوحة المفاتيح لها وحدها */
const isInDialog = () => document.querySelector("[role=dialog]") !== null;

/**
 * مفتاح يعمل حين لا يكتب أحد في حقل، ومع withCtrl في كل مكان.
 * يُسمى بحرفه أو بمكانه (KeyK): لوحة المفاتيح العربية تكتب «ن» مكان K.
 */
export function useShortcut(
  keys: readonly string[],
  run: () => void,
  { withCtrl = false }: { withCtrl?: boolean } = {},
): void {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  const wanted = keys.join(" ");
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) !== withCtrl || event.altKey) return;
      const names = event.shiftKey ? [event.key] : [event.key, event.code];
      if (!wanted.split(" ").some((name) => names.includes(name))) return;
      if (!withCtrl && (isTyping(event.target) || isInDialog())) return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [wanted, withCtrl]);
}

/** زر الحفظ نفسه يُضغط، فما أوقفه يوقف الاختصار أيضاً */
export const useSaveShortcut = (): void =>
  useShortcut(
    ["Enter"],
    () =>
      document.activeElement
        ?.closest("form")
        ?.querySelector<HTMLButtonElement>("button[type=submit]")
        ?.click(),
    { withCtrl: true },
  );
