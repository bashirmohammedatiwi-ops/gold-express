/** ملفات الدعم: القائمة، وتذكرة واحدة بكل ما قيل فيها */
import {
  formatDateTime,
  idParam,
  TICKET_ASKERS,
  TICKET_CHANNELS,
  TICKET_EVENTS,
  TICKET_PRIORITIES,
  TICKET_RATINGS,
  TICKET_STATUSES,
  TICKET_TOPICS,
  TICKET_VIEWS,
  type Ticket,
  type TicketEvent,
  ticketListQuery,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { TicketViewService } from "./ticket-view.service.ts";

const TICKETS: Column<Ticket>[] = [
  { label: "رقمها", kind: "code", value: (t) => String(t.id) },
  { label: "الأولوية", value: (t) => TICKET_PRIORITIES[t.priority].label },
  { label: "الموضوع", value: (t) => TICKET_TOPICS[t.topic].label },
  { label: "من", value: (t) => t.askerName },
  { label: "رقم الشحنة", kind: "code", value: (t) => t.number },
  { label: "الفرع", value: (t) => t.branchName },
  { label: "ما قاله", width: 30, value: (t) => t.text },
  { label: "من يعمل عليها", value: (t) => t.ownerName },
  { label: "موعدها", kind: "moment", value: (t) => t.dueAt },
  { label: "وصلت", kind: "moment", value: (t) => t.openedAt },
  { label: "الحالة", value: (t) => TICKET_STATUSES[t.status] },
  { label: "التقييم", value: (t) => t.rating && TICKET_RATINGS[t.rating] },
  { label: "القناة", value: (t) => TICKET_CHANNELS[t.channel], excelOnly: true },
  { label: "أُغلقت", kind: "moment", value: (t) => t.closedAt, excelOnly: true },
];

const EVENTS: Column<TicketEvent>[] = [
  { label: "متى", kind: "moment", value: (e) => e.at },
  { label: "ماذا", value: (e) => TICKET_EVENTS[e.kind] },
  { label: "من", value: (e) => e.actorName ?? "النظام" },
  { label: "ما كُتب", width: 40, value: (e) => e.note },
];

export function ticketExports(app: App, exporter: Exporter, tickets: TicketViewService): void {
  exporter.route(app, {
    name: "tickets",
    kind: "customers",
    permissions: ["tickets.work", "audit.read"],
    query: ticketListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["العرض", TICKET_VIEWS[query.view]],
      ["تجاوزت مهلتها", query.late ? "نعم" : undefined],
      ["الموضوع", query.topic && TICKET_TOPICS[query.topic].label],
      ["رقم الشحنة", query.number],
      ["الفرع", named("branch", query.branchId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await tickets.list(actor, query, maxRows);
      return {
        title: "تذاكر الدعم",
        sheets: [sheet("التذاكر", TICKETS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "ticket",
    kind: "document",
    permissions: ["tickets.work", "audit.read"],
    query: idParam,
    read: async (actor, { id }) => {
      const ticket = await tickets.get(actor, id);
      return {
        title: `تذكرة الدعم ${id}`,
        sheets: [
          facts("التذكرة", [
            ["الموضوع", TICKET_TOPICS[ticket.topic].label],
            ["الأولوية", TICKET_PRIORITIES[ticket.priority].label],
            ["الحالة", TICKET_STATUSES[ticket.status]],
            [TICKET_ASKERS[ticket.asker], ticket.askerName],
            ["هاتفه", ticket.phone],
            ["الشحنة", ticket.number],
            ["الفرع", ticket.branchName],
            ["القناة", TICKET_CHANNELS[ticket.channel]],
            ["وصلت", formatDateTime(ticket.openedAt)],
            ["سجلها", ticket.openedByName],
            ["من يعمل عليها", ticket.ownerName],
            ["القضية", ticket.caseId && String(ticket.caseId)],
            ["أُغلقت", ticket.closedAt && formatDateTime(ticket.closedAt)],
            ["التقييم", ticket.rating && TICKET_RATINGS[ticket.rating]],
          ]),
          sheet("ما قيل", EVENTS, ticket.events),
        ],
      };
    },
  });
}
