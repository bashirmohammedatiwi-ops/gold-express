/** ملفات فريق التاجر، عنده وعندنا، والأرقام المكررة */
import { idParam, JOBS, type PhoneClash, type TeamLog, type TeamMember } from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { MemberExporter } from "../../exports/member-exporter.ts";
import type { App } from "../../http/module.ts";
import { teamOfMerchant } from "./our-side.ts";
import { listClashes } from "./phone-clash.ts";
import type { TeamService } from "./team.service.ts";
import { governoratesText } from "./team-view.ts";

const STATES: Record<TeamMember["state"], string> = {
  active: "يعمل",
  invited: "دعوة تنتظره",
  invite_ended: "انتهت دعوته",
  stopped: "موقوف",
};
const TEAM: Column<TeamMember>[] = [
  { label: "الاسم", width: 26, value: (m) => m.fullName },
  { label: "الموبايل", kind: "code", value: (m) => m.phone },
  { label: "العمل", value: (m) => JOBS[m.job].label },
  {
    label: "المتاجر",
    width: 30,
    value: (m) => (m.allStores ? "كل المتاجر" : m.stores.map(({ name }) => name).join("، ")),
  },
  { label: "المحافظات", width: 24, value: (m) => governoratesText(m.governorates) },
  { label: "الحالة", value: (m) => STATES[m.state] },
  { label: "آخر دخول", kind: "moment", value: (m) => m.lastSeenAt },
];
const CLASHES: Column<PhoneClash>[] = [
  { label: "الاسم", width: 26, value: (c) => c.fullName },
  { label: "الموبايل", kind: "code", value: (c) => c.phone },
  { label: "طُلبت إضافته إلى", value: (c) => (c.side === "staff" ? "موظفينا" : "فريق تاجر") },
  { label: "التاجر", value: (c) => c.merchantName },
  { label: "الفرع", value: (c) => c.branchName },
  { label: "من طلب", value: (c) => c.askedByName },
  { label: "متى", kind: "moment", value: (c) => c.askedAt },
  {
    label: "القرار",
    value: (c) => (c.isAllowed === null ? "ينتظر" : c.isAllowed ? "مسموح" : "مرفوض"),
  },
  { label: "من قرر", value: (c) => c.decidedByName },
];

const LOG: Column<TeamLog>[] = [
  { label: "متى", kind: "moment", value: (l) => l.at },
  { label: "من", width: 26, value: (l) => l.actorName ?? "النظام" },
  { label: "ماذا", width: 30, value: (l) => l.title },
  { label: "على", width: 26, value: (l) => l.entityLabel },
];

/** ملفات التاجر نفسه من تطبيقه */
export function ownTeamExports(app: App, exporter: MemberExporter, team: TeamService): void {
  exporter.route(app, {
    name: "my-team",
    powers: ["team.manage"],
    query: z.object({}),
    read: async (member) => ({
      title: "الفريق",
      sheets: [sheet("الفريق", TEAM, (await team.read(member)).members)],
    }),
  });
  exporter.route(app, {
    name: "my-team-log",
    powers: ["account.own"],
    query: z.object({}),
    read: async (member, _query, maxRows) => {
      const { items, nextCursor } = await team.log(member, {}, maxRows);
      return {
        title: "سجل الفريق",
        sheets: [sheet("السجل", LOG, items)],
        complete: nextCursor === null,
      };
    },
  });
}

export function merchantTeamExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    name: "merchant-team",
    permissions: ["merchants.read"],
    query: idParam,
    read: async (actor, { id }) => {
      const { merchantName, members } = await teamOfMerchant(db, actor, id);
      return {
        title: `فريق ${merchantName}`,
        sheets: [sheet("الفريق", TEAM, members)],
        complete: true,
      };
    },
  });
  exporter.route(app, {
    name: "phone-clashes",
    permissions: ["system.manage"],
    query: z.object({}),
    read: async (actor, _query, maxRows) => {
      const clashes = await listClashes(db, actor, maxRows + 1);
      return {
        title: "أرقام عندنا وعند تاجر",
        sheets: [sheet("الأرقام", CLASHES, clashes.slice(0, maxRows))],
        complete: clashes.length <= maxRows,
      };
    },
  });
}
