/** الدفتر: يسمع ما يحدث للشحنات ويكتب قيوده، ويعرض أين النقد الآن */
import type { Module } from "../../http/module.ts";
import { cashLineRoutes } from "./cash-line.ts";
import { followMoney } from "./shipment-money.ts";

export const moneyModule: Module = {
  name: "money",
  register(app, { db, events, exporter }) {
    cashLineRoutes(app, exporter, db);
    events.onShipment(followMoney);
  },
};
