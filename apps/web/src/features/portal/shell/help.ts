import type { ScreenHelp } from "@/features/help/screens";

/** شرح شاشات البوابة بكلام التاجر. المفتاح مسار الشاشة، والنجمة مكان الرقم */
const HELP: Record<string, ScreenHelp> = {};

const PATTERNS = Object.keys(HELP).map((path) => ({
  path,
  match: new RegExp(`^${path.replaceAll("*", "[^/]+")}$`),
}));

export function portalHelpAt(pathname: string): ScreenHelp | undefined {
  const found = PATTERNS.find(({ match }) => match.test(pathname));
  return found && HELP[found.path];
}
