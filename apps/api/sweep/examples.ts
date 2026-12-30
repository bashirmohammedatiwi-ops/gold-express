/**
 * ما لا يُكتب من وصف حقوله وحده: حقلان لا يجتمعان، ورمز طوله ثابت، وقائمة يجب أن تكتمل. بدونه يُرفض
 * الطلب لخطأ في كتابته قبل أن يُسأل لمن هو، فلا نعرف هل الباب مغلق
 */
import { codeNow } from "./logins.ts";
import { emptyBranch, own } from "./people.ts";

const alone = undefined;
/** الرمز يُحسب لحظة إرساله */
const withCode = (rest: object = {}): object => ({
  ...rest,
  get code() {
    return codeNow();
  },
});
const PARCEL = {
  ...{ codAmount: 25_000, description: null, declaredValue: null, recipientPhone2: null },
};
export const EXAMPLES: Record<string, object> = {
  "PATCH /api/branches/{id}": {
    ...{ code: "SWP", regionId: null, emergencyPhone: "104" },
    ...{ isActive: true, closeReason: alone, pausedReason: null, areasAtOpening: alone },
  },
  "POST /api/branches": { code: "SWQ", regionId: null },
  "PATCH /api/work-rules": { branchId: emptyBranch },
  "POST /api/users": { scope: "branch", regionId: null, branchId: emptyBranch },
  "POST /api/trips": { expectedAt: new Date(Date.now() + 86_400_000).toISOString() },
  "POST /api/agreements": {
    rates: [
      { originBranchId: null, governorate: "basra", areaId: null, isCenter: true, fee: 5_000 },
    ],
    ...{ startsAt: null, endsAt: null, returnFee: null },
  },
  "POST /v1/shipments": { cod_amount: 25_000, declared_value: null, area: alone },
  "POST /api/covers": { branchId: emptyBranch },
  "POST /api/announcements": { audience: "all", branchId: null, regionId: null },
  "POST /api/announcements/reach": { audience: "all", branchId: null, regionId: null },
  "POST /api/merchant-app/team": withCode(),
  "PUT /api/merchant-app/owner-phone": withCode(),
  "POST /api/merchant-app/keys": withCode({ addresses: [], powers: [], work: "store" }),
  "PUT /api/merchant-app/payout-destination": withCode(),
  "PUT /api/roles/{key}": { grants: [] },
  "PATCH /api/users/{id}": {
    placement: { role: "accountant", scope: "branch", regionId: null, branchId: emptyBranch },
  },
  "PUT /api/couriers/{courierId}/setup": { areaIds: [] },
  "PUT /api/couriers/{courierId}/main": { mainCourierId: own.couriers },
  "PUT /api/merchant-app/team/{id}": withCode({ storeIds: [], governorates: [] }),
  "POST /api/merchant-app/keys/{id}/replace": withCode(),
  "POST /api/merchant-app/partner-asks/{id}/answer": withCode(),
  "PUT /api/merchant-app/keys/{id}/webhook": { url: "https://shop.example.com/hook" },
  "PUT /api/merchant-app/keys/{id}/intake": {
    fields: ["phone", "address", "amount", "reference"].map((field) => ({ field, path: field })),
  },
  "PUT /api/merchant-app/shipments/{number}": PARCEL,
  "POST /api/merchant-app/shipments": { ...PARCEL, moreParcels: alone },
  "POST /api/shipments": PARCEL,
  "POST /api/shipments/entries": PARCEL,
  "POST /api/merchant-app/shipments/{number}/changes": withCode(),
  "POST /api/merchant-app/shipments/{number}/amount": { amount: 25_000 },
  "PATCH /v1/shipments/{number}": {
    ...{ province: "بغداد", area: alone, cod_amount: 25_000, declared_value: null, phone2: null },
  },
  "POST /api/shipments/{number}/take-back": { refund: 5_000 },
  "POST /api/shipments/{number}/amounts": { amount: 25_000, reason: "agreed_less", back: null },
  "POST /api/shipments/{number}/proof/check": { code: "1234" },
  "POST /api/courier-app/stops/{number}/code/check": { code: "1234" },
  "POST /api/amounts/{id}/confirm": { code: "123456" },
  "POST /api/merchant-app/assistant/changes/{id}/confirm": withCode(),
  "POST /api/cases/{id}/decision": { decision: "not_delivered", amount: alone },
  "POST /api/company-goods/{id}/decisions": { quotes: [250_000, 260_000, 270_000], price: 270_000 },
  "PUT /api/carriers/{id}/statuses": {
    statuses: [{ code: "at_hub", meaning: "received", reason: null }],
  },
  "POST /api/carriers/{id}/results": { reason: null, postponedTo: null, amount: null },
  "POST /api/payouts/{id}/send": { carrierId: own.couriers },
  "POST /api/cash-transfers/{id}/parcel": {
    ...{ seal: "123456", carrierId: own.couriers, witnessIds: [own.users, own.couriers] },
  },
  "POST /api/handovers/{id}/value": { seal: "123456" },
};
