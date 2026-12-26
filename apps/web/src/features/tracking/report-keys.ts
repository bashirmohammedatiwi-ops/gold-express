/** مفاتيح ما كتبه هذا الهاتف من بلاغات. بها وحدها تظهر رسائلها، ومن يفتح الرابط في هاتف آخر لا يقرؤها */
const nameOf = (token: string) => `track:${token}`;

export function savedKeys(token: string): string[] {
  try {
    return (localStorage.getItem(nameOf(token)) ?? "").split(",").filter(Boolean);
  } catch {
    // التخزين ممنوع في هذا المتصفح
    return [];
  }
}

export function saveKey(token: string, key: string): void {
  const keys = savedKeys(token);
  if (keys.includes(key)) return;
  try {
    localStorage.setItem(nameOf(token), [...keys, key].join(","));
  } catch {
    // يبقى البلاغ عندنا، ولا يظهر جوابه إلا باتصال
  }
}
