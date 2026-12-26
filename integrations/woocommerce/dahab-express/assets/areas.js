/**
 * يقترح مناطق المحافظة في حقل المنطقة، في صفحة الدفع القديمة والجديدة. اقتراح فقط: من كتب بيده لا يُمنع.
 */
(() => {
  const COUNTRY = "IQ";
  const areasOf = new Map();

  const read = (state) => {
    if (!areasOf.has(state)) {
      const url = new URL(window.dahabExpressAreas);
      url.searchParams.set("state", state);
      const asked = fetch(url).then((answer) => (answer.ok ? answer.json() : []));
      areasOf.set(
        state,
        asked.catch(() => {
          // انقطع الاتصال: يُسأل ثانية في المرة القادمة.
          areasOf.delete(state);
          return [];
        }),
      );
    }
    return areasOf.get(state);
  };

  /** القديمة تكتب billing_city، والجديدة billing-city. */
  const FIELD = /^(billing|shipping|calc_shipping)([-_])city$/;

  const suggest = async (input) => {
    const [, group, mark] = FIELD.exec(input.id);
    const fieldValue = (name) => document.getElementById(group + mark + name)?.value ?? "";
    const country = fieldValue("country");
    const state = fieldValue("state");
    const areas = state && (country === "" || country === COUNTRY) ? await read(state) : [];
    const id = `dahab-express-${input.id}`;
    const list = document.getElementById(id) ?? document.createElement("datalist");
    list.id = id;
    list.replaceChildren(...areas.map((name) => new Option(name, name)));
    if (!list.isConnected) {
      document.body.append(list);
    }
    input.setAttribute("list", id);
    // متصفحات تملأ المدينة من عنوان محفوظ، فتغطي اقتراحاتنا.
    input.setAttribute("autocomplete", "off");
  };

  document.addEventListener("focusin", ({ target }) => {
    if (target instanceof HTMLInputElement && FIELD.test(target.id)) {
      suggest(target);
    }
  });
})();
