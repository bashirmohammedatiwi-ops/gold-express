/** مربع يُمسح بالهاتف. مكتبته تنزل حين يُطلب، فلا تحملها صفحة الدخول لمن لا يربط هاتفه الآن */
export const qrImage = async (text: string): Promise<string> =>
  (await import("qrcode")).default.toDataURL(text, { margin: 1, width: 400 });
