/** شحنة كانت مع المندوب يوماً: معه الآن، أو في كشف خرج به. غيرها لا يكتب عنها شيئاً من هاتفه */
import { and, eq, exists, or } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { courierManifests, manifestItems, shipments } from "../../db/schema/index.ts";

export const carriedBy = (tx: Tx, courierId: string) =>
  or(
    eq(shipments.courierId, courierId),
    exists(
      tx
        .select()
        .from(manifestItems)
        .innerJoin(courierManifests, eq(courierManifests.id, manifestItems.manifestId))
        .where(
          and(
            eq(manifestItems.shipmentId, shipments.id),
            eq(courierManifests.courierId, courierId),
          ),
        ),
    ),
  );
