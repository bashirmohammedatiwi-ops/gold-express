/**
 * ما كُتب في الشاشة ولم يُحفظ. مرة واحدة لكل اللوحة، فلا يحتاج نموذج جديد أن يتذكر حمايته.
 * يُحفظ العنصر نفسه: ما أُغلق أو حُفظ فخرج من الصفحة لا يُسأل عنه.
 */
const written = new Set<Element>();
/** ما ضُغط فيه آخر زر. إذا نجح الحفظ فهو الذي حُفظ */
let acting: Element | undefined;

/** data-unsaved لما يُكتب خارج نموذج، كعدّ النقد. وأزراره كتابة أيضاً */
const BOX = "form, [data-unsaved]";
const boxOf = (target: EventTarget | null): Element | undefined =>
  (target instanceof Element && target.closest(BOX)) || undefined;

/** كلمة البحث وما يكتبه الماسح ليسا كتابة تضيع */
const isPassing = (target: EventTarget | null) =>
  target instanceof Element &&
  (target.matches("[type=search]") || target.closest("[data-instant]") !== null);

export const hasUnsaved = (inside: Node = document): boolean =>
  [...written].some((box) => box.isConnected && inside.contains(box));

export const forgetUnsaved = (): void => written.clear();

/** ينادى بعد كل حفظ ناجح، من lib/queries.ts */
export function forgetSaved(): void {
  for (const box of written) if (!box.isConnected || acting?.contains(box)) written.delete(box);
}

/** ملء الحقول من نموذج محفوظ لا يطلق حدث الكتابة في المتصفح. */
export function markWritten(target: EventTarget | null): void {
  const box = boxOf(target);
  if (box && !isPassing(target)) written.add(box);
}

export function watchWriting(): () => void {
  const onInput = ({ target }: Event) => markWritten(target);
  const onClick = ({ target }: Event) => {
    const button = target instanceof Element && target.closest("button");
    if (!button) return;
    acting = boxOf(button);
    if (acting?.matches("[data-unsaved]")) written.add(acting);
  };
  document.addEventListener("input", onInput, { capture: true });
  document.addEventListener("click", onClick, { capture: true });
  return () => {
    document.removeEventListener("input", onInput, { capture: true });
    document.removeEventListener("click", onClick, { capture: true });
  };
}
