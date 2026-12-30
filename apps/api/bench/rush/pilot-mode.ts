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
