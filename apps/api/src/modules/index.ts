/**
 * أقسام النظام. القسم الجديد مجلد فيه مساراته وخدمته واختباراته، وسطر هنا، بلا تعديل على بقية الأقسام.
 * الخطوات كاملة في docs/adding-a-module.md
 */
import type { Module } from "../http/module.ts";
import { agreementsModule } from "./agreements/agreements.routes.ts";
import { areasModule } from "./areas/areas.routes.ts";
import { auditModule } from "./audit/audit.routes.ts";
import { authModule } from "./auth/auth.routes.ts";
import { customersModule } from "./customers/customers.routes.ts";
import { dashboardModule } from "./dashboard/dashboard.routes.ts";
import { merchantsModule } from "./merchants/merchants.routes.ts";
import { moduleSwitchesModule } from "./module-switches/module-switches.routes.ts";
import { organizationModule } from "./organization/organization.routes.ts";
import { pricesModule } from "./prices/prices.routes.ts";
import { rolesModule } from "./roles/roles.routes.ts";
import { shipmentsModule } from "./shipments/shipments.routes.ts";
import { usersModule } from "./users/users.routes.ts";

export const MODULES: readonly Module[] = [
  authModule,
  dashboardModule,
  organizationModule,
  rolesModule,
  usersModule,
  areasModule,
  merchantsModule,
  pricesModule,
  agreementsModule,
  shipmentsModule,
  customersModule,
  auditModule,
  moduleSwitchesModule,
];
