/** الدفتر: يسمع ما يحدث للشحنات ويكتب قيوده */
import type { Module } from "../../http/module.ts";
import { followMoney } from "./shipment-money.ts";

export const moneyModule: Module = {
  name: "money",
  register(_app, { events }) {
    events.onShipment(followMoney);
  },
};
