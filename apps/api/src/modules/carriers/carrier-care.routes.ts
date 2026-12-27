/**
 * ما عند شركة توصيل يبقى محسوباً ولو أُطفئ قسم الشركات بعد أن خرج إليها.
 * لذلك هذا المستمع قسم وحده يعمل دائماً، ولا مسار له.
 */
import type { Module } from "../../http/module.ts";
import { followCarrier } from "./follow-carrier.ts";

export const carrierCareModule: Module = {
  name: "carrier-care",
  register(_app, { events }) {
    events.onShipment(followCarrier);
  },
};
