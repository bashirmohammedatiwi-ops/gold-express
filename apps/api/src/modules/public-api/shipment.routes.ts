/** شحنات الواجهة: إنشاء واحدة أو دفعة، وقراءتها وتعديلها وإلغاؤها وملصقها */
import {
  type ApiBatch,
  type ApiShipmentInput,
  apiAnsweredSchema,
  apiAnswerWaysSchema,
  apiBatchBody,
  apiBatchReference,
  apiBatchSchema,
  apiCountsQuery,
  apiCountsSchema,
  apiLabelsQuery,
  apiNumber,
  apiReplyBody,
  apiShipmentBody,
  apiShipmentEditBody,
  apiShipmentPageSchema,
  apiShipmentSchema,
  apiShipmentsQuery,
  apiShipmentsSchema,
} from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import type { Config } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { metaOf } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import { batchTurns } from "../../lib/batch-turns.ts";
import { sendLabels } from "../labels/label-file.ts";
import type { KeyAuth } from "../merchant-keys/key-auth.ts";
import { countCreated } from "../merchant-keys/unusual-use.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import { ApiProblem, asProblem, bodyOf, problemOf } from "./api-problem.ts";
import { warningsOf } from "./api-shipment-view.ts";
import type { ApiShipments } from "./api-shipments.ts";
import { noteOf } from "./request-log.ts";

interface Needs {
  db: Db;
  config: Config;
  /** ما يعمل عليه المفتاح: الحقيقي أو التجريبي */
  shipmentsOf: (auth: KeyAuth) => ApiShipments;
}
const numberParam = z.object({ number: apiNumber });
/** يُحفظ من الدفعة هذا العدد في الوقت نفسه، فتبقى اتصالات القاعدة لغيرها */
const AT_ONCE = 4;
const BATCH_BYTES = 512 * 1024;

export function shipmentRoutes(v1: App, guard: ApiGuard, { db, config, shipmentsOf }: Needs): void {
  v1.post(
    "/shipments",
    {
      onRequest: guard("shipments.create"),
      bodyLimit: BATCH_BYTES,
      // الواحدة والدفعة شكلان لمسار واحد، فيُفحص كل منهما في مكانه برسالة تخصه
      validatorCompiler: () => (value: unknown) => ({ value }),
      schema: {
        body: z.union([apiShipmentBody, apiBatchBody]),
        response: { 200: z.union([apiBatchSchema, apiShipmentSchema]), 201: apiShipmentSchema },
      },
    },
    async (request, reply) => {
      const sent: unknown = request.body;
      if (typeof sent === "object" && sent !== null && "shipments" in sent) {
        return createBatch(request, sent);
      }
      const { isNew, shipment } = await createOne(request, sent);
      if (isNew) await countCreated(db, keyOf(request).member, 1);
      return reply.status(isNew ? 201 : 200).send(shipment);
    },
  );

  async function createOne(request: FastifyRequest, sent: unknown) {
    const auth = keyOf(request);
    const input = readShipment(sent);
    request.apiNote = noteOf({ reference: input.reference, phone: input.phone });
    const made = await shipmentsOf(auth).create(auth.member, input, metaOf(request));
    const { number } = made.shipment;
    request.apiNote = noteOf({ reference: input.reference, number, phone: input.phone });
    if (!hasUnknownFields(sent)) return made;
    const warnings = [...made.shipment.warnings, ...warningsOf(["unknown_fields"])];
    return { ...made, shipment: { ...made.shipment, warnings } };
  }

  /** كل واحدة في معاملتها، فتُحفظ الصحيحة ويعود سبب كل مرفوضة */
  async function createBatch(request: FastifyRequest, sent: object): Promise<ApiBatch> {
    const list = apiBatchBody.safeParse(sent);
    if (!list.success) throw new ApiProblem(422, "batch_size", "shipments");
    const { shipments } = list.data;
    return batchTurns.run(keyOf(request).member.merchantId, () => saveBatch(request, shipments));
  }

  async function saveBatch(
    request: FastifyRequest,
    shipments: readonly unknown[],
  ): Promise<ApiBatch> {
    const results: ApiBatch["results"] = [];
    let created = 0;
    const waiting = [...shipments.entries()];
    const work = async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const [index, one] = next;
        const reference = referenceOf(one);
        try {
          const { isNew, shipment } = await createOne(request, one);
          if (isNew) created += 1;
          results[index] = { reference, shipment, error: null };
        } catch (error) {
          const problem = asProblem(error, request);
          results[index] = { reference, shipment: null, error: bodyOf(problem).error };
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    const refused = results.filter(({ error }) => error !== null).length;
    request.apiNote = `دفعة ${results.length}، ورُفض منها ${refused}`;
    await countCreated(db, keyOf(request).member, created);
    return { created, refused, results };
  }

  v1.get(
    "/shipments",
    {
      onRequest: guard("shipments.read"),
      schema: { querystring: apiShipmentsQuery, response: { 200: apiShipmentsSchema } },
    },
    async (request) => {
      const auth = keyOf(request);
      return shipmentsOf(auth).list(auth.member, request.query);
    },
  );
  v1.get(
    "/shipments/counts",
    {
      onRequest: guard("shipments.read"),
      schema: { querystring: apiCountsQuery, response: { 200: apiCountsSchema } },
    },
    async (request) => {
      const auth = keyOf(request);
      return shipmentsOf(auth).counts(auth.member, request.query);
    },
  );
  v1.get(
    "/shipments/:number",
    {
      onRequest: guard("shipments.read"),
      schema: { params: numberParam, response: { 200: apiShipmentPageSchema } },
    },
    async (request) => {
      const auth = keyOf(request);
      return shipmentsOf(auth).get(auth.member, request.params.number);
    },
  );
  v1.patch(
    "/shipments/:number",
    {
      onRequest: guard("shipments.create"),
      schema: {
        params: numberParam,
        body: apiShipmentEditBody,
        response: { 200: apiShipmentSchema },
      },
    },
    async (request) => {
      const auth = keyOf(request);
      const { params, body } = request;
      return shipmentsOf(auth).edit(auth.member, params.number, body, metaOf(request));
    },
  );
  v1.post(
    "/shipments/:number/cancel",
    {
      onRequest: guard("shipments.create"),
      schema: { params: numberParam, response: { 200: apiShipmentSchema } },
    },
    async (request) => {
      const auth = keyOf(request);
      return shipmentsOf(auth).cancel(auth.member, request.params.number, metaOf(request));
    },
  );
  v1.get(
    "/shipments/:number/answer",
    {
      onRequest: guard("changes.request"),
      schema: { params: numberParam, response: { 200: apiAnswerWaysSchema } },
    },
    async (request) => {
      const auth = keyOf(request);
      return shipmentsOf(auth).answerWays(auth.member, request.params.number);
    },
  );
  v1.post(
    "/shipments/:number/answer",
    {
      onRequest: guard("changes.request"),
      schema: { params: numberParam, body: apiReplyBody, response: { 200: apiAnsweredSchema } },
    },
    async (request) => {
      const auth = keyOf(request);
      const { params, body } = request;
      request.apiNote = noteOf({ number: params.number });
      return shipmentsOf(auth).answer(auth.member, params.number, body, metaOf(request));
    },
  );
  v1.get(
    "/shipments/:number/label",
    {
      onRequest: guard("shipments.create", "shipments.handover"),
      schema: { params: numberParam, response: { 200: labelFile } },
    },
    async (request, reply) => {
      const auth = keyOf(request);
      const labels = await shipmentsOf(auth).labels(auth.member, [request.params.number]);
      return sendLabels(reply, labels, "label", config);
    },
  );
  v1.get(
    "/labels",
    {
      onRequest: guard("shipments.create", "shipments.handover"),
      schema: { querystring: apiLabelsQuery, response: { 200: labelFile } },
    },
    async (request, reply) => {
      const auth = keyOf(request);
      const labels = await shipmentsOf(auth).labels(auth.member, request.query.numbers);
      return sendLabels(reply, labels, "label", config);
    },
  );
}

/** الملف نفسه لا JSON. وخطؤه JSON كغيره */
const labelFile = {
  description: "PDF",
  content: { "application/pdf": { schema: z.string().meta({ format: "binary" }) } },
};

function readShipment(sent: unknown): ApiShipmentInput {
  if (typeof sent !== "object" || sent === null) throw new ApiProblem(422, "wrong_type");
  const read = apiShipmentBody.safeParse(sent);
  if (!read.success) throw problemOf(read.error.issues, sent);
  return read.data;
}

/** ليعرف أيها رُفضت، ولو كان ما أرسله غير صحيح */
function referenceOf(sent: unknown): string | null {
  const reference = apiBatchReference.safeParse(sent);
  return reference.success ? reference.data.reference : null;
}

const KNOWN = new Set(Object.keys(apiShipmentBody.shape));
const hasUnknownFields = (sent: unknown): boolean =>
  typeof sent === "object" && sent !== null && Object.keys(sent).some((key) => !KNOWN.has(key));
