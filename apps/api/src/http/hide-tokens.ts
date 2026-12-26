/** روابط يكفي حملها للدخول: صفحة الزبون واستقبال الطلبات. رمزها لا يُكتب في سجل */
export const hideTokens = (url: string): string => url.replace(/\/(in|track)\/[^/?]+/, "/$1/…");
