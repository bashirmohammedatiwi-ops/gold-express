/** أنظمة الشركات التي نعرف شكلها */
import type { CarrierSystem } from "@dahab/shared";
import type { Address, Connector, Meaning } from "./connector.ts";
import { DAHAB_MEANINGS, dahabConnector } from "./dahab.ts";

export const CONNECTORS: Record<CarrierSystem, (at: Address) => Connector> = {
  dahab: dahabConnector,
};
/** ما نعرفه من حالات هذا النظام قبل أن يصل منه خبر */
export const MEANINGS_OF: Record<CarrierSystem, Meaning[]> = { dahab: DAHAB_MEANINGS };
