/** الشركاء: صاحب الحساب يجيب من يطلب العمل باسمه */
import { idParam, partnerAnswerBody } from "@dahab/shared";
import { metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { phoneCodesFor } from "../merchant-team/phone-codes.ts";
import { PartnerAsks } from "./partner-asks.ts";

export const partnersModule: Module = {
  name: "partners",
  register(app, { db, config }) {
    const asks = new PartnerAsks(db, phoneCodesFor(app, db, config));
    app.post(
      "/api/merchant-app/partner-asks/:id/answer",
      {
        onRequest: allowMember("account.own"),
        schema: { params: idParam, body: partnerAnswerBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await asks.answer(memberOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
  },
};
