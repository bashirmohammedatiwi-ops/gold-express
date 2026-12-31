/** نقرأ الاختيار قبل الاتصال بأي قاعدة، ولا نسمح بتجربة أصغر عند خطأ في كتابة الخيار. */
export function pilotMode(
  command: "pilot" | "restore",
  args = process.argv.slice(2),
): "--full" | "--all-delivered" | undefined {
  const mode = args[0];
  if (args.length > 1 || (mode !== undefined && mode !== "--full" && mode !== "--all-delivered"))
    throw new Error(`bench:${command} [--full | --all-delivered]`);
  return mode;
}

/** النقل عبر خادمين محليين اختياري في تجربة الاستعادة المعزولة وحدها. */
export function restoreOptions(args = process.argv.slice(2)) {
  const rest = args.filter((arg) => arg !== "--http");
  if (args.length - rest.length > 1) throw new Error("bench:restore accepts --http once");
  return { mode: pilotMode("restore", rest), http: args.length !== rest.length };
}
