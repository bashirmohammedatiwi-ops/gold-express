import type { ScreenHelp } from "./screens";

/** شرح شاشات بوابة، بالمسار. الاسم نفسه أولاً: ‎/money/old‎ شاشة وحدها، لا واحدة من ‎/money/*‎ */
export function helpFinder(screens: Record<string, ScreenHelp>) {
  const patterns = Object.entries(screens)
    .filter(([path]) => path.includes("*"))
    .map(([path, help]) => ({
      help,
      match: new RegExp(`^${path.replaceAll("*", "[^/]+")}$`),
    }));
  return (pathname: string): ScreenHelp | undefined =>
    screens[pathname] ?? patterns.find(({ match }) => match.test(pathname))?.help;
}
