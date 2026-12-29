import type { KeyboardEvent } from "react";

type Control = HTMLInputElement | HTMLSelectElement;
const CONTROLS = "input:not([type=file], [type=radio], [type=checkbox]), select";
/** لا تلزم، ولا تُترك بلا أن يمر عليها: بلا منطقة لا أجرة ولا مندوب */
const VISITED = ["areaId"];

/**
 * Enter ينقل إلى أول حقل لازم فارغ بعده، وعند آخرها يحفظ. الماسح يكتب الوصل ثم Enter،
 * فيبدأ الذي بعده وحده. ما يمتلئ من المثبت أو من سجل الزبون لا يتوقف عنده أحد.
 */
export function moveOnEnter(event: KeyboardEvent<HTMLFormElement>): void {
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
