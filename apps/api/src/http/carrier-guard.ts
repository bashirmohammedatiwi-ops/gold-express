/** من صاحب الطلب في بوابة شركات التوصيل. كوكي وجلسة غير ما للموظفين وللتجار */
import type { CarrierUserJob } from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import type { CarrierUser } from "../lib/carrier-user.ts";
import { forbidden, unauthenticated } from "../lib/errors.ts";
import type { CarrierAuth, CarrierSessions } from "../modules/carrier-portal/carrier-sessions.ts";

declare module "fastify" {
  interface FastifyRequest {
    carrierAuth: CarrierAuth | null;
  }
  interface FastifyInstance {
    carrierSessions: CarrierSessions;
  }
}

export const CARRIER_COOKIE = "dahab_carrier";
/** يبقى بعد الخروج، ويعرف جهاز من دخل منه سابقاً */
export const CARRIER_DEVICE_COOKIE = "dahab_carrier_device";

export function carrierAuthOf({ carrierAuth }: FastifyRequest): CarrierAuth {
  if (!carrierAuth) throw unauthenticated();
  return carrierAuth;
}
export const carrierUserOf = (request: FastifyRequest): CarrierUser => carrierAuthOf(request).user;

export const carrierSignedIn = async (request: FastifyRequest) => {
  const token = request.cookies[CARRIER_COOKIE];
  request.carrierAuth = token ? await request.server.carrierSessions.resolve(token) : null;
  carrierAuthOf(request);
};

/** الحساب والمطابقة ومن يدخل البوابة: للمدير */
export const allowCarrier = (job: CarrierUserJob) => [
  carrierSignedIn,
  async (request: FastifyRequest) => {
    if (carrierUserOf(request).job !== job) throw forbidden("هذه للمدير في شركتك");
  },
];
