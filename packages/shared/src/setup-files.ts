/**
 * المناطق والأسعار من Excel. الأعمدة بأسماء ملف التنزيل نفسه، فيُنزَّل ما عندنا ويُعدَّل ويُرفع.
 */
import { z } from "zod";
import { text } from "./contracts/fields.ts";
import {
  type Columns,
  column,
  positive,
  problem,
  province,
  readTable,
  templateOf,
} from "./table-columns.ts";
import { placeKey } from "./written-place.ts";

export const SETUP_LIMITS = { bytes: 2 * 1024 * 1024, rows: 2000 } as const;

export const ZONE_NAMES = { center: "مركز المحافظة", outskirts: "أطراف المحافظة" } as const;
export const EVERY_BRANCH = "كل الفروع";
export const AREA_STATES = { active: "نوصل لها", stopped: "متوقفة" } as const;
export const PRICE_ENDS = "ينتهي السعر";

/** خانة لها جوابان، وبأي صيغة معتادة كُتب كل منهما */
const either = (yes: readonly string[], no: readonly string[]) =>
  z.string().transform((written, ctx) => {
    const key = placeKey(written);
    if (yes.map(placeKey).includes(key)) return true;
    return no.map(placeKey).includes(key) ? false : problem(ctx, `اكتب ${yes[0]} أو ${no[0]}`);
  });
const zone = either(
  [ZONE_NAMES.center, "المركز", "مركز"],
  [ZONE_NAMES.outskirts, "الأطراف", "أطراف"],
);

const FILES = {
  areas: {
    label: "المناطق",
    note: "سطر لكل منطقة. المنطقة الموجودة تُعدَّل، والجديدة تُضاف، وما ليس في الملف يبقى كما هو",
    columns: {
      governorate: column("المحافظة", "النجف", province),
      name: column("المنطقة", "حي السعد", text(120, 2)),
      isCenter: column("الموقع", ZONE_NAMES.center, zone),
      branch: column("يوصل لها فرع", "النجف", text(120)),
      isActive: column(
        "الحالة",
        AREA_STATES.active,
        // null: تبقى كما هي، والجديدة نوصل لها
        z.union([
          z.literal("").transform(() => null),
          either([AREA_STATES.active], [AREA_STATES.stopped]),
        ]),
      ),
    },
  },
  prices: {
    label: "الأسعار",
    note: "سطر لكل سعر. ما ليس في الملف يبقى على سعره. والسعر لا يُمحى، فالشحنات السابقة تبقى عليه",
    columns: {
      governorate: column("المحافظة", "البصرة", province),
      isCenter: column("الموقع", ZONE_NAMES.center, zone),
      /** null: من أي فرع */
      branch: column(
        "من فرع",
        EVERY_BRANCH,
        text(120, 0).transform((v) =>
          v === "" || placeKey(v) === placeKey(EVERY_BRANCH) ? null : v,
        ),
      ),
      /** null: ينتهي، فيرجع إلى المستوى الأعم */
      fee: column(
        "الأجرة (د.ع)",
        "5000",
        z.string().transform((written, ctx) => {
          if (placeKey(written) === placeKey(PRICE_ENDS)) return null;
          const fee = positive.safeParse(written);
          return fee.success ? fee.data : problem(ctx, fee.error.issues[0]?.message ?? "غير واضح");
        }),
      ),
    },
  },
} as const satisfies Record<string, { label: string; note: string; columns: Columns }>;

export type SetupFileKind = keyof typeof FILES;
export const SETUP_FILE_LABELS = { areas: FILES.areas.label, prices: FILES.prices.label } as const;
export type SetupFields = {
  [K in SetupFileKind]: {
    [F in keyof (typeof FILES)[K]["columns"]]: (typeof FILES)[K]["columns"][F] extends {
      reads: infer T extends z.ZodType;
    }
      ? z.output<T>
      : never;
  };
};
export const setupTemplate = (kind: SetupFileKind) => ({
  note: FILES[kind].note,
  ...templateOf(FILES[kind].columns),
});
export const readSetupFile = <K extends SetupFileKind>(kind: K, lines: readonly string[][]) =>
  readTable<SetupFields[K]>(FILES[kind].columns, lines);
