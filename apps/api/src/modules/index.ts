/**
 * أقسام النظام. القسم الجديد مجلد فيه مساراته وخدمته واختباراته، وسطر هنا، بلا تعديل على بقية الأقسام.
 * الخطوات كاملة في docs/adding-a-module.md
 */
import type { Module } from "../http/module.ts";
import { advancesModule } from "./advances/advances.routes.ts";
import { agreementsModule } from "./agreements/agreements.routes.ts";
import { amountsModule } from "./amounts/amounts.routes.ts";
import { areasModule } from "./areas/areas.routes.ts";
import { assistantModule } from "./assistant/assistant.routes.ts";
import { assistantCareModule } from "./assistant/assistant-care.routes.ts";
import { auditModule } from "./audit/audit.routes.ts";
import { authModule } from "./auth/auth.routes.ts";
import { branchAlertsModule } from "./branch-alerts/branch-alerts.routes.ts";
import { branchCashModule } from "./branch-cash/branch-cash.routes.ts";
import { branchRoutesModule } from "./branch-routes/branch-routes.routes.ts";
import { bulkModule } from "./bulk/bulk.routes.ts";
import { carrierPortalModule } from "./carrier-portal/carrier-portal.routes.ts";
import { carrierCareModule } from "./carriers/carrier-care.routes.ts";
import { carriersModule } from "./carriers/carriers.routes.ts";
import { casesModule } from "./cases/cases.routes.ts";
import { cashModule } from "./cash/cash.routes.ts";
import { changesModule } from "./changes/changes.routes.ts";
import { chargesModule } from "./charges/charges.routes.ts";
import { companyGoodsModule } from "./company-goods/company-goods.routes.ts";
import { compensationsModule } from "./compensations/compensations.routes.ts";
import { courierAppModule } from "./courier-app/courier-app.routes.ts";
import { courierDaysModule } from "./courier-days/courier-days.routes.ts";
import { courierDevicesModule } from "./courier-devices/courier-devices.routes.ts";
import { courierReportsModule } from "./courier-reports/courier-reports.routes.ts";
import { customerPrivacyModule } from "./customer-privacy/customer-privacy.routes.ts";
import { customersModule } from "./customers/customers.routes.ts";
import { dashboardModule } from "./dashboard/dashboard.routes.ts";
import { deliveryProofModule } from "./delivery-proof/delivery-proof.routes.ts";
import { dispatchModule } from "./dispatch/dispatch.routes.ts";
import { earlyPayModule } from "./early-pay/early-pay.routes.ts";
import { expensesModule } from "./expenses/expenses.routes.ts";
import { exportFilesModule } from "./export-files/export-files.routes.ts";
import { followUpsModule } from "./follow-ups/follow-ups.routes.ts";
import { handoversModule } from "./handovers/handovers.routes.ts";
import { labelsModule } from "./labels/labels.routes.ts";
import { ledgerChecksModule } from "./ledger-checks/ledger-checks.routes.ts";
import { manifestsModule } from "./manifests/manifests.routes.ts";
import { merchantApprovalsModule } from "./merchant-approvals/merchant-approvals.routes.ts";
import { merchantBusinessModule } from "./merchant-business/merchant-business.routes.ts";
import { merchantHelpModule } from "./merchant-help/merchant-help.routes.ts";
import { merchantKeysModule } from "./merchant-keys/merchant-keys.routes.ts";
import { merchantMoneyModule } from "./merchant-money/merchant-money.routes.ts";
import { merchantPresetsModule } from "./merchant-presets/merchant-presets.routes.ts";
import { merchantShipmentsModule } from "./merchant-shipments/merchant-shipments.routes.ts";
import { merchantShopModule } from "./merchant-shop/merchant-shop.routes.ts";
import { merchantTeamModule } from "./merchant-team/merchant-team.routes.ts";
import { merchantsModule } from "./merchants/merchants.routes.ts";
import { messagesModule } from "./messages/messages.routes.ts";
import { phoneMessagesModule } from "./messages/phone-messages.routes.ts";
import { moduleSwitchesModule } from "./module-switches/module-switches.routes.ts";
import { moneyModule } from "./money/money.routes.ts";
import { moneyReportsModule } from "./money-reports/money-reports.routes.ts";
import { noticesModule } from "./notices/notices.routes.ts";
import { officialFeesModule } from "./official-fees/official-fees.routes.ts";
import { openingBalancesModule } from "./opening-balances/opening-balances.routes.ts";
import { openingsModule } from "./openings/openings.routes.ts";
import { organizationModule } from "./organization/organization.routes.ts";
import { partnersModule } from "./partners/partners.routes.ts";
import { payoutsModule } from "./payouts/payouts.routes.ts";
import { photosModule } from "./photos/photos.routes.ts";
import { pricesModule } from "./prices/prices.routes.ts";
import { publicApiModule } from "./public-api/public-api.routes.ts";
import { quickEntryModule } from "./quick-entry/quick-entry.routes.ts";
import { reasonsModule } from "./reasons/reasons.routes.ts";
import { reportsModule } from "./reports/reports.routes.ts";
import { returnsModule } from "./returns/returns.routes.ts";
import { rolesModule } from "./roles/roles.routes.ts";
import { savedSearchesModule } from "./saved-searches/saved-searches.routes.ts";
import { scansModule } from "./scans/scans.routes.ts";
import { shipmentUploadsModule } from "./shipment-uploads/shipment-uploads.routes.ts";
import { shipmentsModule } from "./shipments/shipments.routes.ts";
import { storeWorkModule } from "./store-work/store-work.routes.ts";
import { ticketsModule } from "./tickets/tickets.routes.ts";
import { trackingModule } from "./tracking/tracking.routes.ts";
import { trainingModule } from "./training/training.routes.ts";
import { transfersModule } from "./transfers/transfers.routes.ts";
import { tripsModule } from "./trips/trips.routes.ts";
import { usersModule } from "./users/users.routes.ts";
import { watchModule } from "./watch/watch.routes.ts";
import { webhooksModule } from "./webhooks/webhooks.routes.ts";
import { workRulesModule } from "./work-rules/work-rules.routes.ts";

export const MODULES: readonly Module[] = [
  authModule,
  dashboardModule,
  organizationModule,
  rolesModule,
  usersModule,
  areasModule,
  merchantsModule,
  merchantTeamModule,
  merchantApprovalsModule,
  merchantKeysModule,
  partnersModule,
  photosModule,
  pricesModule,
  agreementsModule,
  shipmentsModule,
  bulkModule,
  savedSearchesModule,
  labelsModule,
  trackingModule,
  merchantShipmentsModule,
  merchantPresetsModule,
  merchantShopModule,
  merchantBusinessModule,
  shipmentUploadsModule,
  quickEntryModule,
  publicApiModule,
  webhooksModule,
  workRulesModule,
  reasonsModule,
  tripsModule,
  branchRoutesModule,
  moneyModule,
  carrierCareModule,
  casesModule,
  compensationsModule,
  companyGoodsModule,
  followUpsModule,
  ticketsModule,
  assistantCareModule,
  assistantModule,
  changesModule,
  amountsModule,
  chargesModule,
  cashModule,
  payoutsModule,
  carriersModule,
  carrierPortalModule,
  merchantHelpModule,
  merchantMoneyModule,
  earlyPayModule,
  advancesModule,
  transfersModule,
  expensesModule,
  branchCashModule,
  ledgerChecksModule,
  officialFeesModule,
  openingsModule,
  openingBalancesModule,
  courierDaysModule,
  manifestsModule,
  courierDevicesModule,
  courierAppModule,
  courierReportsModule,
  deliveryProofModule,
  dispatchModule,
  scansModule,
  handoversModule,
  noticesModule,
  messagesModule,
  phoneMessagesModule,
  storeWorkModule,
  returnsModule,
  reportsModule,
  moneyReportsModule,
  branchAlertsModule,
  customerPrivacyModule,
  customersModule,
  auditModule,
  exportFilesModule,
  moduleSwitchesModule,
  trainingModule,
  watchModule,
];
