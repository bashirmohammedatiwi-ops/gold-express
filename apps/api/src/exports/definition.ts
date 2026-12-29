/** ما يعرّفه كل قسم عن ملفه، وكيف تصير بياناته ملفاً واحداً باسم صاحبه */
import { EXPORT_LIMITS, formatDateTime, isoDayOf, type Permission } from "@dahab/shared";
import type { z } from "zod";
import type { Tx } from "../db/client.ts";
import type { Actor } from "../lib/actor.ts";
import type { ExportDocument, Sheet } from "./document.ts";
import { describeFilters, type Filter } from "./filters.ts";

export const FORMATS = {
  xlsx: {
    label: "Excel",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    /** ما فوقها يُجهَّز في الخلفية */
    directRows: EXPORT_LIMITS.directRows,
    maxRows: EXPORT_LIMITS.maxRows,
  },
  // ورقة مطبوعة أطول من هذه لا يقرؤها أحد، فلا تُجهَّز في الخلفية أيضاً
  pdf: { label: "PDF", mime: "application/pdf", directRows: 2000, maxRows: 2000 },
} as const;
export type ExportFormat = keyof typeof FORMATS;

export interface Content {
  title: string;
  sheets: Sheet[];
  /** false إذا كانت القائمة أطول مما طُلب */
  complete?: boolean;
  /** «مسودة» لما لم يُعتمد، و«ملغى» لما لم يعد سارياً */
  stamp?: "مسودة" | "ملغى" | null;
}

export interface Definition<Query extends z.ZodType> {
  /** آخر المسار: ‎/api/exports/<name> */
  name: string;
  /** own لما يخص صاحب الطلب نفسه: يفتحه كل من دخل، والقراءة تحصره في ما له */
  permissions: readonly [Permission, ...Permission[]] | "own";
  query: Query;
  /**
   * - customers: قائمة فيها بيانات زبائن، فتدخل في حد اليوم.
   * - document: مستند رسمي برقمه. خروجه مرة ثانية «نسخة».
   */
  kind?: "customers" | "document";
  /** يقبل طلب الهواتف كاملة. القسم يظهرها إذا كان actor.seesPhones */
  hasPhones?: true;
  filters?: (query: z.output<Query>) => Filter[];
  /** يقرأ بخدمة الشاشة نفسها، فلا يصل الملف إلى ما لا تصل إليه. maxRows حجم الدفعة المطلوبة */
  read: (actor: Actor, query: z.output<Query>, maxRows: number) => Promise<Content>;
}

export const countRows = ({ sheets }: Content): number =>
  sheets.reduce((sum, { rows }) => sum + rows.length, 0);
export const fits = (content: Content, maxRows: number): boolean =>
  content.complete !== false && countRows(content) <= maxRows;

export interface Description {
  about: [label: string, value: string][];
  /** كما تُكتب في السجل */
  filters: string;
  /** فرع صاحبه أو إقليمه. undefined لمن يرى الشركة كلها */
  place: string | undefined;
}

/** الفلاتر والنطاق بأسمائها، باسم المستخدم نفسه فلا تكشف اسماً خارج نطاقه */
export async function describe<Query extends z.ZodType>(
  tx: Tx,
  { filters }: Definition<Query>,
  actor: Actor,
  query: z.output<Query>,
): Promise<Description> {
  const chosen = await describeFilters(tx, filters?.(query) ?? []);
  const [scope] = await describeFilters(tx, [
    ["النطاق", actor.branchId === null ? undefined : { of: "branch", id: actor.branchId }],
    ["النطاق", actor.regionId === null ? undefined : { of: "region", id: actor.regionId }],
  ]);
  return {
    about: scope ? [scope, ...chosen] : chosen,
    filters: chosen.map(([label, value]) => `${label}: ${value}`).join("، ") || "بلا فلاتر",
    place: scope?.[1],
  };
}

export function documentOf(
  { title, sheets }: Content,
  { about, place }: Description,
  by: { fullName: string; at: Date; stamp: string | null },
): { document: ExportDocument; fileName: string } {
  const named = by.stamp ? `${title} (${by.stamp})` : title;
  const parts = [named, place, isoDayOf(by.at)].filter((part) => part !== undefined);
  return {
    document: {
      title: named,
      about: [
        ...about,
        ["نزّله", by.fullName],
        ["وقت البيانات", formatDateTime(by.at.toISOString())],
      ],
      sheets,
    },
    fileName: parts.join("-").replace(/[\s/\\]+/g, "-"),
  };
}
