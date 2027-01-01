/** كل قائمة كما تركها صاحبها في هذا اللسان: يفتح منها شحنة ثم يرجع، فيجد فلاتره وبحثه */
const left = new Map<string, string>();

export const rememberList = (path: string, query: string): void => {
  left.set(path, query);
};
/** رابط فيه فلاتره من عنده يبقى كما هو */
export const asLeft = (href: string): string => {
  const query = left.get(href);
  return query ? `${href}?${query}` : href;
};
