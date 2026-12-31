/** ملفات مركز الرسائل. الهاتف فيها مخفي وسطه، فالرسالة تُعرف من شحنتها */
import {
  ANNOUNCEMENT_STATUSES,
  type Announcement,
  AUDIENCES,
  formatDateTime,
  MESSAGE_REASONS,
  MESSAGE_STATUSES,
  type MessageStop,
  type MessageTemplate,
  MOMENTS,
  type PhoneMessage,
  phoneMessageListQuery,
  STOPPERS,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import type { AnnouncementsService } from "./announcements.service.ts";
import type { MessageLogService } from "./log.service.ts";
import type { StopsService } from "./stops.service.ts";
import type { TemplatesService } from "./templates.service.ts";

const MESSAGES: Column<PhoneMessage>[] = [
  { label: "كُتبت", kind: "moment", value: (m) => m.createdAt },
  { label: "عن", width: 22, value: (m) => (m.moment ? MOMENTS[m.moment].label : "إعلان") },
  { label: "الشحنة", kind: "code", value: (m) => m.shipmentNumber },
  { label: "التاجر", value: (m) => m.merchantName },
  { label: "الفرع", value: (m) => m.branchName },
  { label: "الهاتف", kind: "code", value: (m) => m.phone },
  { label: "النص", width: 60, value: (m) => m.text },
  { label: "الأجزاء", kind: "number", value: (m) => m.parts, total: true },
  { label: "الحالة", value: (m) => MESSAGE_STATUSES[m.status] },
  { label: "السبب", width: 30, value: (m) => m.reason && MESSAGE_REASONS[m.reason] },
  { label: "أُرسلت", kind: "moment", value: (m) => m.sentAt },
];
const STOPS: Column<MessageStop>[] = [
  { label: "الهاتف", kind: "code", value: (s) => s.phone },
  { label: "أوقفها", value: (s) => STOPPERS[s.by] },
  { label: "الموظف", value: (s) => s.byName },
  { label: "متى", kind: "moment", value: (s) => s.at },
];
const TEMPLATES: Column<MessageTemplate>[] = [
  { label: "الحالة", width: 26, value: (t) => MOMENTS[t.moment].label },
  { label: "تُرسل", value: (t) => (t.isOn ? "نعم" : "لا") },
  { label: "النص", width: 60, value: (t) => t.text },
  { label: "شحنات في 30 يوماً", kind: "number", value: (t) => t.monthly },
  { label: "غيّرها", value: (t) => t.updatedByName },
  { label: "متى", kind: "moment", value: (t) => t.updatedAt },
];
const ANNOUNCEMENTS: Column<Announcement>[] = [
  { label: "العنوان", width: 28, value: (a) => a.title },
  { label: "النص", width: 60, value: (a) => a.text },
  { label: "المكان", value: (a) => a.placeName ?? "الشركة كلها" },
  {
    label: "لمن",
    width: 26,
    value: (a) => (a.merchantNames.length > 0 ? a.merchantNames.join("، ") : AUDIENCES[a.audience]),
  },
  { label: "الحالة", value: (a) => ANNOUNCEMENT_STATUSES[a.status] },
  { label: "تجار", kind: "number", value: (a) => a.reach?.merchants ?? null },
  { label: "يصل تطبيقهم", kind: "number", value: (a) => a.reach?.people ?? null },
  { label: "فتحوه", kind: "number", value: (a) => a.read },
  { label: "رسائل هاتف", kind: "number", value: (a) => a.sms?.sent ?? null },
  { label: "أعدّه", value: (a) => a.preparedByName },
  { label: "قرره", value: (a) => a.decidedByName },
  { label: "متى", value: (a) => a.decidedAt && formatDateTime(a.decidedAt) },
];

interface Sources {
  announcements: AnnouncementsService;
  templates: TemplatesService;
  log: MessageLogService;
  stops: StopsService;
}
export function messageExports(
  app: App,
  exporter: Exporter,
  { announcements, templates, log, stops }: Sources,
): void {
  exporter.route(app, {
    name: "phone-messages",
    permissions: ["messages.manage", "tickets.work", "audit.read"],
    query: phoneMessageListQuery.omit({ cursor: true }),
    filters: ({ status, q }) => [
      ["الحالة", status && MESSAGE_STATUSES[status]],
      ["البحث", q],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await log.list(actor, query, maxRows);
      return {
        title: "سجل الرسائل",
        sheets: [sheet("الرسائل", MESSAGES, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "message-stops",
    permissions: ["messages.manage", "tickets.work", "audit.read"],
    query: z.object({}),
    read: async (actor, _query, maxRows) => {
      const { items, total } = await stops.list(actor, undefined, maxRows);
      return {
        title: "أرقام أوقفت رسائلنا",
        sheets: [sheet("الأرقام", STOPS, items)],
        complete: total <= maxRows,
      };
    },
  });
  exporter.route(app, {
    name: "message-templates",
    permissions: ["messages.manage"],
    query: z.object({}),
    read: async (actor) => ({
      title: "رسائل الزبائن",
      sheets: [sheet("النصوص", TEMPLATES, await templates.list(actor))],
    }),
  });
  exporter.route(app, {
    name: "announcements",
    permissions: ["messages.manage"],
    query: z.object({}),
    read: async (actor, _query, maxRows) => {
      const { items, nextCursor } = await announcements.list(actor, undefined, maxRows);
      return {
        title: "إعلانات للتجار",
        sheets: [sheet("الإعلانات", ANNOUNCEMENTS, items)],
        complete: nextCursor === null,
      };
    },
  });
}
