/** مع E2E_SLOT تعمل نسخة ثانية بجانب الأولى. رابط السيرفر يُثبَّت عند البناء، فلكل نسخة بناؤها */
export const slot = Number(process.env.E2E_SLOT ?? 0);
export const web = `http://localhost:${3100 + slot}`;
export const apiOrigin = `http://127.0.0.1:${4100 + slot}`;
