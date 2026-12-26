/** ملفات المساعدة: طلبات التاجر وما قيل في كل منها، وتعويضاته */
import {
  idParam,
  OWN_COMPENSATION_BASES,
  OWN_COMPENSATION_REASONS,
  OWN_COMPENSATION_STATES,
  OWN_TICKET_LABELS,
  OWN_TICKET_LINES,
  type OwnCompensation,
  type OwnTicketLine,
  type OwnTicketRow,
  ownCompensationListQuery,
  ownTicketListQuery,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { MemberExporter } from "../../exports/member-exporter.ts";
import type { App } from "../../http/module.ts";
import type { OwnCompensationsReader } from "./own-compensations.reader.ts";
import type { OwnTicketsService } from "./own-tickets.service.ts";

const TICKETS: Column<OwnTicketRow>[] = [
  { label: "الطلب", kind: "number", width: 10, value: (t) => t.id },
  { label: "عن ماذا", width: 24, value: (t) => t.title },
  { label: "رقم الشحنة", value: (t) => t.number },
  { label: "الزبون", value: (t) => t.recipientName },
  { label: "كتبه", value: (t) => t.byName },
  { label: "التاريخ", kind: "moment", value: (t) => t.openedAt },
  { label: "الحالة", value: (t) => OWN_TICKET_LABELS[t.status] },
];
const LINES: Column<OwnTicketLine>[] = [
  { label: "الوقت", kind: "moment", value: (l) => l.at },
  { label: "من", value: (l) => l.byName ?? "ذهب اكسبرس" },
  { label: "ما حدث", value: (l) => OWN_TICKET_LINES[l.kind] },
  { label: "النص", width: 50, value: (l) => l.note },
];
const COMPENSATIONS: Column<OwnCompensation>[] = [
  { label: "رقم الشحنة", value: (c) => c.number },
  { label: "الزبون", value: (c) => c.recipientName },
  { label: "ما حدث", value: (c) => OWN_COMPENSATION_REASONS[c.reason] },
  { label: "كيف حُسب", value: (c) => OWN_COMPENSATION_BASES[c.basis] },
  { label: "قررنا (د.ع)", kind: "number", value: (c) => c.amount, total: true },
  { label: "دخل حسابك (د.ع)", kind: "number", value: (c) => c.paidAmount, total: true },
  { label: "الحالة", value: (c) => OWN_COMPENSATION_STATES[c.state] },
  { label: "السبب", width: 40, value: (c) => c.why },
  { label: "متى قررنا", kind: "moment", value: (c) => c.decidedAt },
];

export function ownHelpExports(
  app: App,
  exporter: MemberExporter,
  tickets: OwnTicketsService,
  compensations: OwnCompensationsReader,
): void {
  exporter.route(app, {
    name: "my-tickets",
    powers: ["tickets.open", "claims.open", "money.use"],
    hasCustomers: true,
    query: ownTicketListQuery.omit({ cursor: true }),
    read: async (member, query, maxRows) => {
      const { items, nextCursor } = await tickets.list(member, query, maxRows);
      return {
        title: "طلباتي",
        sheets: [sheet("الطلبات", TICKETS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "my-ticket",
    powers: ["tickets.open", "claims.open", "money.use"],
    query: idParam,
    read: async (member, { id }) => {
      const ticket = await tickets.get(member, id);
      return {
        title: `طلب رقم ${id}`,
        sheets: [
          facts("الطلب", [
            ["عن ماذا", ticket.title],
            ["رقم الشحنة", ticket.number],
            ["الزبون", ticket.recipientName],
            ["الحالة", OWN_TICKET_LABELS[ticket.status]],
          ]),
          sheet("ما قيل فيه", LINES, ticket.lines),
        ],
        complete: true,
      };
    },
  });
  exporter.route(app, {
    name: "my-compensations",
    powers: ["claims.open", "money.use"],
    hasCustomers: true,
    query: ownCompensationListQuery.omit({ cursor: true }),
    read: async (member, _, maxRows) => {
      const { items, nextCursor } = await compensations.list(member, {}, maxRows);
      return {
        title: "تعويضاتي",
        sheets: [sheet("التعويضات", COMPENSATIONS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "my-compensation",
    powers: ["claims.open", "money.use"],
    query: idParam,
    read: async (member, { id }) => ({
      title: `تعويض رقم ${id}`,
      sheets: [sheet("التعويض", COMPENSATIONS, [await compensations.get(member, id)])],
      complete: true,
    }),
  });
}
