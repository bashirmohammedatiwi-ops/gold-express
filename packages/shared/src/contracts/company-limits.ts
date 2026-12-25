/** حد الشركة كلها على ما تدفعه للتجار قبل وصول ماله. يُفحص عند منح مبلغ جديد فقط */
import { z } from "zod";

export const COMPANY_LIMIT_KINDS = ["early_pay", "advances"] as const;
export type CompanyLimitKind = (typeof COMPANY_LIMIT_KINDS)[number];

export const companyLimitSchema = z.object({
  limit: z.number().int().nullable(),
  granted: z.number().int(),
  setByName: z.string().nullable(),
  setAt: z.string().nullable(),
});
export type CompanyLimit = z.infer<typeof companyLimitSchema>;
const MOST_FOR_COMPANY = 100_000_000_000;
export const companyLimitBody = z.object({
  limit: z.number("اكتب المبلغ").int().min(0).max(MOST_FOR_COMPANY, "المبلغ كبير جداً"),
});
