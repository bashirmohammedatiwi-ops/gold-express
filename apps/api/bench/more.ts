/**
 * يوم عمل جديد في القاعدة نفسها، في ثلاث دقائق بدل بنائها من جديد: كل تشغيل لقياس الذروة واليوم يسلّم
 * شحنات فتنفد. pnpm --filter @dahab/api bench:more [شحنات اليوم]
 */
import { Client } from "pg";
import { addShipmentDays } from "../src/cli/demo/shipment-days.ts";
import { OWNER_URL } from "./env.ts";

const owner = new Client({ connectionString: OWNER_URL });
await owner.connect();
await addShipmentDays(owner, 1, Number(process.argv[2] ?? 150_000));
await owner.query("vacuum analyze shipments, shipment_events, merchant_dues");
await owner.end();
