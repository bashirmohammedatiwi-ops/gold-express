/** من صاحب الطلب في تطبيق التاجر. كوكي وجلسة غير ما للموظفين، فلا يفتح أحدهما باب الآخر */
import { type MemberPower, memberCan } from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import { AppError, forbidden, unauthenticated } from "../lib/errors.ts";
import type { SignedMember } from "../lib/member.ts";
import type { MemberAuth, MemberSessions } from "../modules/merchant-team/member-sessions.ts";

declare module "fastify" {
  interface FastifyRequest {
    memberAuth: MemberAuth | null;
  }
  interface FastifyInstance {
    memberSessions: MemberSessions;
  }
}

export const MEMBER_COOKIE = "dahab_merchant";
/** يبقى بعد الخروج، ويعرف هاتف من دخل منه سابقاً */
export const DEVICE_COOKIE = "dahab_merchant_device";

export function memberAuthOf({ memberAuth }: FastifyRequest): MemberAuth {
  if (!memberAuth) throw unauthenticated();
  return memberAuth;
}
export function memberOf(request: FastifyRequest): SignedMember {
  const { member } = memberAuthOf(request);
  if (!member) throw new AppError(403, "choose_place", "اختر أين تعمل أولاً");
  return member;
}

/** دخل، ولو لم يختر التاجر بعد */
export const memberSignedIn = async (request: FastifyRequest) => {
  const token = request.cookies[MEMBER_COOKIE];
  request.memberAuth = token ? await request.server.memberSessions.resolve(token) : null;
  memberAuthOf(request);
};

/** يعمل عند تاجر، وله واحدة من هذه الصلاحيات على الأقل */
export const allowMember = (...anyOf: [MemberPower, ...MemberPower[]]) => [
  memberSignedIn,
  async (request: FastifyRequest) => {
    const member = memberOf(request);
    if (!anyOf.some((power) => memberCan(member, power))) throw forbidden("ليست لديك صلاحية");
  },
];

/** التاجر الموقوف يتابع الجاري ولا ينشئ جديداً */
export const createsShipments = [
  ...allowMember("shipments.create"),
  async (request: FastifyRequest) => {
    if (!memberOf(request).isMerchantActive) {
      throw forbidden("الحساب متوقف، فلا تُنشأ شحنات جديدة. تواصل معنا");
    }
  },
];
