/** شركة في يومها الأول على سيرفر فارغ: فرع ومدير ومندوب وتاجر، كما يُنشئهم موظفوها من اللوحة */
import type { ActivationStarted, DeviceRequest } from "@dahab/shared";
import { Desk } from "./office.ts";

type Hired = { temporaryPassword: string };

export async function firstDay(admin: { phone: string; temporary: string }) {
  const office = await Desk.hired(admin.phone, admin.temporary);
  const { id: branchId } = await office.post<{ id: number }>("/branches", {
    ...{ code: "NJF", name: "فرع النجف", governorate: "najaf", regionId: null },
    ...{ phone: null, address: null, stage: "working" },
  });
  const place = { scope: "branch", regionId: null, branchId, stationId: null };
  const manager = { role: "branch_manager", fullName: "سلام جبار", phone: "07700000103" };
  const { temporaryPassword } = await office.post<Hired>("/users", { ...manager, ...place });
  const desk = await Desk.hired(manager.phone, temporaryPassword);
  const courier = { role: "courier", fullName: "حيدر كاظم", phone: "07700000111" };
  const hired = await desk.post<Hired>("/users", { ...courier, ...place });
  const owner = { name: "أزياء ليان", phone: "07821000130" };
  const { id: merchantId } = await desk.post<{ id: number }>("/merchants", {
    ...{ ...owner, branchId, address: "شارع المدينة", goodsType: "ملابس", allowOpen: false },
  });
  const started = await desk.post<ActivationStarted>(`/merchants/${merchantId}/activation`, {
    phone: null,
  });
  return {
    courier: { phone: courier.phone, temporary: hired.temporaryPassword },
    owner: { phone: owner.phone, name: owner.name, temporary: started.temporaryPassword },
    /** الهاتف الواحد الذي ينتظر الآن */
    approvesPhone: async () => {
      const [request] = await desk.get<DeviceRequest[]>("/device-requests");
      await desk.post(`/device-requests/${request?.id}/decision`, { approve: true });
    },
  };
}
