/** إدارة فريق التاجر من تطبيقه، والاطلاع عليه وعلى الأرقام المكررة من عندنا */
import {
  codeFromSchema,
  decisionBody,
  idParam,
  idText,
  memberCodeBody,
  merchantMemberSchema,
  newOwnerPhoneBody,
  phoneClashSchema,
  supportNoteBody,
  teamAddBody,
  teamAddedSchema,
  teamChangeBody,
  teamLogQuery,
  teamLogSchema,
  teamSchema,
  temporaryPasswordSchema,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import { stopIdleMembers } from "./idle.ts";
import { memberLoginRoutes } from "./member-login.routes.ts";
import { MemberLogin } from "./member-login.ts";
import { merchantTeamExports, ownTeamExports } from "./merchant-team.exports.ts";
import { NewDevices } from "./new-devices.ts";
import { openCodesFor, stopForOwner, teamOfMerchant } from "./our-side.ts";
import { OwnerPhone } from "./owner-phone.ts";
import { decideClash, listClashes } from "./phone-clash.ts";
import { phoneCodesFor } from "./phone-codes.ts";
import { TeamService } from "./team.service.ts";

const HOUR = 3_600_000;

export const merchantTeamModule: Module = {
  name: "merchant-team",
  register(app, { db, config, events, background, exporter, memberExporter }) {
    const codes = phoneCodesFor(app, db, config);
    memberLoginRoutes(
      app,
      { login: new MemberLogin(db, codes), devices: new NewDevices(db) },
      config,
    );
    const team = new TeamService(db, codes, events);
    background.add({ name: "idle_members", everyMs: HOUR, run: () => stopIdleMembers(db, events) });
    teamRoutes(app, team);
    ownerPhoneRoutes(app, new OwnerPhone(db, codes));
    ownTeamExports(app, memberExporter, team);
    merchantTeamExports(app, exporter, db);

    const one = z.object({ id: idText, memberId: idText });
    app.get(
      "/api/merchants/:id/team",
      {
        onRequest: allow("merchants.read"),
        schema: { params: idParam, response: { 200: z.array(merchantMemberSchema) } },
      },
      async (request) => (await teamOfMerchant(db, actorOf(request), request.params.id)).members,
    );
    const helps = {
      onRequest: allow("merchant_teams.stop"),
      schema: { params: one, body: supportNoteBody, response: { 200: ok } },
    };
    app.post("/api/merchants/:id/team/:memberId/codes", helps, async (request) => {
      const { params, body } = request;
      await openCodesFor(db, actorOf(request), { ...params, ...body }, metaOf(request));
      return done;
    });
    app.post("/api/merchants/:id/team/:memberId/stop", helps, async (request) => {
      const { params, body } = request;
      await stopForOwner(db, events, actorOf(request), { ...params, ...body }, metaOf(request));
      return done;
    });
    app.get(
      "/api/phone-clashes",
      {
        onRequest: allow("system.manage"),
        schema: { response: { 200: z.array(phoneClashSchema) } },
      },
      async (request) => listClashes(db, actorOf(request)),
    );
    app.post(
      "/api/phone-clashes/:id/decision",
      {
        onRequest: allow("system.manage"),
        schema: { params: idParam, body: decisionBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await decideClash(db, actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
  },
};

function teamRoutes(app: App, team: TeamService): void {
  const managers = allowMember("team.manage");
  const owner = allowMember("account.own");

  app.get(
    "/api/merchant-app/team",
    { onRequest: managers, schema: { response: { 200: teamSchema } } },
    async (request) => team.read(memberOf(request)),
  );
  app.post(
    "/api/merchant-app/team",
    { onRequest: managers, schema: { body: teamAddBody, response: { 200: teamAddedSchema } } },
    async (request) => team.add(memberOf(request), request.body, metaOf(request)),
  );
  app.put(
    "/api/merchant-app/team/:id",
    {
      onRequest: managers,
      schema: { params: idParam, body: teamChangeBody, response: { 200: ok } },
    },
    async (request) => {
      await team.change(memberOf(request), request.params.id, request.body, metaOf(request));
      return done;
    },
  );
  for (const [path, step] of [
    ["stop", "stop"],
    ["resume", "resume"],
    ["invite", "inviteAgain"],
  ] as const) {
    app.post(
      `/api/merchant-app/team/:id/${path}`,
      { onRequest: managers, schema: { params: idParam, response: { 200: ok } } },
      async (request) => {
        await team[step](memberOf(request), request.params.id, metaOf(request));
        return done;
      },
    );
  }
  app.post(
    "/api/merchant-app/team/:id/password",
    {
      onRequest: managers,
      schema: { params: idParam, response: { 200: temporaryPasswordSchema } },
    },
    async (request) => ({
      temporaryPassword: await team.givePassword(
        memberOf(request),
        request.params.id,
        metaOf(request),
      ),
    }),
  );
  app.get(
    "/api/merchant-app/team-log",
    {
      onRequest: owner,
      schema: { querystring: teamLogQuery, response: { 200: teamLogSchema } },
    },
    async (request) => team.log(memberOf(request), request.query),
  );
  app.post(
    "/api/merchant-app/owner-code",
    { onRequest: owner, schema: { response: { 200: codeFromSchema } } },
    async (request) => team.askForCode(memberOf(request), metaOf(request)),
  );
}

function ownerPhoneRoutes(app: App, phones: OwnerPhone): void {
  const owner = allowMember("account.own");
  app.post(
    "/api/merchant-app/owner-phone/code",
    { onRequest: owner, schema: { body: memberCodeBody, response: { 200: ok } } },
    async (request) => {
      await phones.askNew(memberOf(request), request.body.phone, metaOf(request));
      return done;
    },
  );
  app.put(
    "/api/merchant-app/owner-phone",
    { onRequest: owner, schema: { body: newOwnerPhoneBody, response: { 200: ok } } },
    async (request) => {
      await phones.change(memberOf(request), request.body, metaOf(request));
      return done;
    },
  );
}
