/**
 * واجهة الربط /v1 لأنظمة التجار. الدخول بمفتاح في ترويسة Authorization، لا بكوكي.
 * الأسماء بالإنجليزية وبشرطة سفلية، والأخطاء برموز ثابتة: انظر api-errors.ts
 */
import type { App, Module } from "../../http/module.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { AmountWriter } from "../amounts/amount-writer.ts";
import { OwnAmountsService } from "../amounts/own-amounts.service.ts";
import { learnAreaName } from "../areas/written-area.ts";
import { ChangeWriter } from "../changes/change-writer.ts";
import { OwnChangesService } from "../changes/own-changes.service.ts";
import { OwnHandoversService } from "../handovers/own-handovers.service.ts";
import { PickupsService } from "../handovers/pickups.service.ts";
import { OwnTicketsService } from "../merchant-help/own-tickets.service.ts";
import type { KeyAuth } from "../merchant-keys/key-auth.ts";
import { OwnMoneyService } from "../merchant-money/own-money.service.ts";
import { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { OwnStores } from "../merchant-shop/own-stores.ts";
import { phoneCodesFor } from "../merchant-team/phone-codes.ts";
import { PhotosService } from "../photos/photos.service.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { WebhooksService } from "../webhooks/webhooks.service.ts";
import { createApiGuard, forLiveKeys } from "./api-guard.ts";
import { ApiProblem, bodyOf } from "./api-problem.ts";
import { approvalRoutes } from "./approval.routes.ts";
import { caseRoutes } from "./case.routes.ts";
import { docsRoutes } from "./docs.routes.ts";
import { eventRoutes } from "./event.routes.ts";
import { deleteOldOrders, intakeRoutes, takeRoute } from "./intake/intake.routes.ts";
import { IntakesService } from "./intake/intakes.service.ts";
import { OrderTaker } from "./intake/order-taker.ts";
import { linkScope } from "./link-scope.ts";
import { LiveReturns } from "./live-returns.ts";
import { LiveShipments } from "./live-shipments.ts";
import { LiveStores } from "./live-stores.ts";
import { merchantRoutes } from "./merchant.routes.ts";
import { orderRoutes } from "./order.routes.ts";
import { pickupRoutes } from "./pickup.routes.ts";
import { placeRoutes } from "./place.routes.ts";
import { deleteOldRequests } from "./request-log.ts";
import { returnRoutes } from "./return.routes.ts";
import { shipmentRoutes } from "./shipment.routes.ts";
import { pluginRoutes } from "./shop-plugin.ts";
import { statementRoutes } from "./statement.routes.ts";
import { timeAnswers } from "./status/answer-time.ts";
import { deleteOldMinutes, LinkCounter } from "./status/link-counter.ts";
import { statusRoutes } from "./status/link-status.routes.ts";
import { storeRoutes } from "./store.routes.ts";
import { systemRoutes } from "./system.routes.ts";
import { testRoutes } from "./test.routes.ts";
import { TestReturns } from "./test-returns.ts";
import { deleteOldTests, TestShipments } from "./test-shipments.ts";
import { TestStores } from "./test-stores.ts";
import { tryRoute } from "./try-key.ts";

const HOUR = 3_600_000;
/** مرات في كل دقيقة، فلا تغيب دقيقة لأن مهمة تأخرت */
const COUNT_EVERY = 20_000;

export const publicApiModule: Module = {
  name: "public-api",
  register(app, { db, config, events, background, photos: store }) {
    events.onShipment(learnAreaName);
    background.add({ name: "api_log", everyMs: HOUR, run: () => deleteOldRequests(db) });
    background.add({ name: "api_tests", everyMs: HOUR, run: () => deleteOldTests(db) });
    background.add({ name: "intake_orders", everyMs: HOUR, run: () => deleteOldOrders(db) });
    const counter = new LinkCounter(db);
    background.add({ name: "link_minutes", everyMs: COUNT_EVERY, run: () => counter.write() });
    background.add({ name: "link_history", everyMs: HOUR, run: () => deleteOldMinutes(db) });
    app.decorateRequest("keyAuth", null);
    app.decorateRequest("apiCode", null);
    app.decorateRequest("apiNote", null);

    const writer = new OwnShipmentsWriter(db, events, trackingBase(config));
    const links = { tracking: trackingBase(config), api: config.API_ORIGIN ?? config.WEB_ORIGIN };
    const guard = createApiGuard(db);
    const changer = new ChangeWriter(events, new OperationsService(db, events));
    const changes = new OwnChangesService(db, changer, phoneCodesFor(app, db, config));
    const live = new LiveShipments({ db, writer, links, changes, store });
    const tests = new TestShipments(db, writer, links);
    const handovers = new OwnHandoversService(db, new OperationsService(db, events));
    const [liveReturns, testReturns] = [new LiveReturns(db, handovers), new TestReturns(db)];
    const [liveStores, testStores] = [new LiveStores(db, new OwnStores(db)), new TestStores(db)];
    const amounts = new OwnAmountsService(db, new AmountWriter(changer));
    const cases = { db, tickets: new OwnTicketsService(db), photos: new PhotosService(db, store) };
    const shipmentsOf = ({ mode }: KeyAuth) => (mode === "live" ? live : tests);
    tryRoute(app, db, tests);
    const taker = new OrderTaker(db, shipmentsOf);
    intakeRoutes(app, new IntakesService(db, taker, links.api));
    app.register(
      async (v1: App) => {
        linkScope(v1, db);
        v1.setNotFoundHandler((_request, reply) =>
          reply.status(404).send(bodyOf(new ApiProblem(404, "not_found"))),
        );
        timeAnswers(v1, (request, status, ms) =>
          counter.add({ accountId: request.keyAuth?.accountId ?? null, status, ms }),
        );
        docsRoutes(v1, links.api);
        statusRoutes(v1, db);
        takeRoute(v1, db, taker);
        pluginRoutes(v1, links.api);
        shipmentRoutes(v1, guard, { db, config, shipmentsOf });
        orderRoutes(v1, guard, { db, shipmentsOf });
        returnRoutes(v1, guard, ({ mode }) => (mode === "live" ? liveReturns : testReturns));
        storeRoutes(v1, guard, ({ mode }) => (mode === "live" ? liveStores : testStores));
        testRoutes(v1, guard, tests);
        eventRoutes(v1, guard, db);
        placeRoutes(v1, guard, db, writer);
        systemRoutes(v1, guard, db, new WebhooksService(db, config));
        const liveOnly = forLiveKeys(guard);
        merchantRoutes(v1, liveOnly, db);
        pickupRoutes(v1, liveOnly, db, new PickupsService(db));
        caseRoutes(v1, liveOnly, cases);
        approvalRoutes(v1, liveOnly, { db, amounts, live });
        statementRoutes(v1, liveOnly, db, new OwnMoneyService(db));
      },
      { prefix: "/v1" },
    );
  },
};
