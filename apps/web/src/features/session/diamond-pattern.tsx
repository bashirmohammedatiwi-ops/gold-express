/** نقشة المعينات من الهوية: شحنات كثيرة، وواحدة منها في مكانها الآن */
const LIT = new Set(["0:4", "2:2", "4:3", "3:7", "5:5"]);
const GOLD = "2:4";
export function DiamondPattern() {
  const rows = Array.from({ length: 6 }, (_, row) => row);
  const columns = Array.from({ length: 9 }, (_, column) => column);
  return (
    <svg
      aria-hidden
      viewBox="0 0 740 600"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-x-0 top-1/6 h-2/3 w-full"
    >
      {rows.flatMap((row) =>
        columns.map((column) => {
          const key = `${row}:${column}`;
          const x = column * 98.7 - (row % 2 ? 49 : 0);
          const y = 50 + row * 98.7;
          return (
            <path
              key={key}
              d={`M${x} ${y - 42}l42 42-42 42-42-42Z`}
              fill={key === GOLD ? "var(--color-gold)" : "#fff"}
              fillOpacity={key === GOLD ? 1 : LIT.has(key) ? 0.17 : 0.05}
            />
          );
        }),
      )}
    </svg>
  );
}
