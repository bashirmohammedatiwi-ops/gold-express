/** ما ينتظر اتصالاً بالتجار، ليُقسَّم على من يتصل */
import {
  type Activation,
  type MerchantApprovals,
  OWN_METHOD_LABELS,
  type PayeeRequest,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import type { Actor } from "../../lib/actor.ts";

type Payee = PayeeRequest["now"];
const payeeText = ({ method, receivers }: Payee) =>
  `${OWN_METHOD_LABELS[method]}: ${receivers.join("، ") || "لم يسجل أحداً"}`;

const ACTIVATIONS: Column<Activation>[] = [
  { label: "التاجر", value: (a) => a.merchantName },
  { label: "الفرع", value: (a) => a.branchName },
  { label: "رقم العقد", kind: "code", value: (a) => a.contractPhone },
  { label: "الرقم الذي يدخل به", kind: "code", value: (a) => a.phone },
  { label: "بدأه", value: (a) => a.startedByName },
  { label: "التاريخ", kind: "moment", value: (a) => a.startedAt },
];
const PAYEES: Column<PayeeRequest>[] = [
  { label: "التاجر", value: (p) => p.merchantName },
  { label: "الفرع", value: (p) => p.branchName },
  { label: "رقم العقد", kind: "code", value: (p) => p.contractPhone },
  { label: "المسجل الآن", value: (p) => payeeText(p.now) },
  { label: "المطلوب", value: (p) => payeeText(p.wanted) },
  { label: "طلبه", value: (p) => p.askedByName },
  { label: "التاريخ", kind: "moment", value: (p) => p.askedAt },
];

export const merchantApprovalExports = (
  app: App,
  exporter: Exporter,
  read: (actor: Actor, limit: number) => Promise<MerchantApprovals>,
): void =>
  exporter.route(app, {
    name: "merchant-approvals",
    permissions: ["merchants.read"],
    hasPhones: true,
    query: z.object({}),
    read: async (actor, _query, limit) => {
      const { activations, payees } = await read(actor, limit + 1);
      return {
        title: "تجار ينتظرون اتصالنا",
        sheets: [
          sheet("تفعيل الحسابات", ACTIVATIONS, activations),
          sheet("من يستلم المال", PAYEES, payees),
        ],
      };
    },
  });
