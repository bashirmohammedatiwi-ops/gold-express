/** سعران متفق عليهما: واحد سارٍ وواحد ينتظر الموافقة. يمران من الخدمة نفسها، فلهما سجل وموافقة */
import type { Db } from "../../db/client.ts";
import { AgreementsService } from "../../modules/agreements/agreements.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoUser } from "./company.ts";

export async function addAgreements(
  db: Db,
  people: { admin: DemoUser; najafManager: DemoUser },
  merchantIds: { agreed: number; pending: number },
): Promise<void> {
  const agreements = new AgreementsService(db);
  const manager = actorFrom(people.najafManager);
  const terms = { storeId: null, startsAt: null, endsAt: null, returnFee: null };
  const everywhere = { originBranchId: null, areaId: null, governorate: null, isCenter: null };
  const { id } = await agreements.propose(
    manager,
    {
      ...terms,
      merchantId: merchantIds.agreed,
      reason: "يرسل أكثر من 300 شحنة في الشهر",
      rates: [{ ...everywhere, governorate: "najaf", isCenter: true, fee: 4000 }],
    },
    META,
  );
  await agreements.decide(actorFrom(people.admin), id, { approve: true, note: null }, META);
  await agreements.propose(
    manager,
    {
      ...terms,
      merchantId: merchantIds.pending,
      reason: "عرض من شركة منافسة",
      rates: [{ ...everywhere, fee: 4500 }],
    },
    META,
  );
}
