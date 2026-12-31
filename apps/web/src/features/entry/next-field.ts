import type { KeyboardEvent } from "react";

type Control = HTMLInputElement | HTMLSelectElement;
const CONTROLS = "input:not([type=file], [type=radio], [type=checkbox]), select";
/** لا تلزم، ولا تُترك بلا أن يمر عليها: بلا منطقة لا أجرة ولا مندوب */
const VISITED = ["areaId"];

/**
 * Enter ينقل إلى أول حقل لازم فارغ بعده، وعند آخرها يحفظ. الماسح يكتب الوصل ثم Enter،
 * فيبدأ الذي بعده وحده. ما يمتلئ من المثبت أو من سجل الزبون لا يتوقف عنده أحد.
 */
function moveOnEnter(event: KeyboardEvent<HTMLFormElement>): void {
  const { target, currentTarget: form } = event;
  if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
  if (!(target instanceof HTMLElement) || !target.matches(CONTROLS)) return;
  event.preventDefault();
  const controls = [...form.querySelectorAll<Control>(CONTROLS)];
  const next = controls
    .slice(controls.indexOf(target as Control) + 1)
    .find(
      ({ disabled, required, name, value }) =>
        !disabled && value === "" && (required || VISITED.includes(name)),
    );
  if (next) next.focus();
  else form.requestSubmit();
}

/** الرجوع يمرّ بالحقول الأساسية حتى الممتلئة، ولا يرسل الوصل من أول حقل. */
export function stepThrough(event: KeyboardEvent<HTMLFormElement>) {
  if (
    event.key !== "Enter" ||
    event.defaultPrevented ||
    event.nativeEvent.isComposing ||
    event.altKey ||
    event.metaKey ||
    event.ctrlKey
  )
    return;
  if (!event.shiftKey) return moveOnEnter(event);
  const target = event.target;
  if (
    !(target instanceof HTMLInputElement || target instanceof HTMLSelectElement) ||
    target.matches("[type=checkbox],[type=radio],[type=file]")
  )
    return;
  event.preventDefault();
  const fields = Array.from(
    event.currentTarget.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input,select"),
  );
  const index = fields.indexOf(target);
  for (let i = index - 1; i >= 0; i--) {
    const field = fields[i];
    if (
      !field ||
      field.matches(":disabled,[type=hidden],[type=checkbox],[type=radio],[type=file]") ||
      !field.getClientRects().length
    )
      continue;
    if (field.required || field.name === "reference" || field.name === "areaId") {
      field.focus();
      return;
    }
  }
}
