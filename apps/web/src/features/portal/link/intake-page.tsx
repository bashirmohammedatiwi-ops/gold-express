"use client";

import { INTAKE_LIMITS, type Intake, inOrderWords } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  CheckLine,
  Dot,
  FormError,
  ListState,
  More,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { PortalPage } from "../shell/page";
import { SureDialog } from "../shell/sure-dialog";
import { type FieldMap, FieldsMap, missingIn } from "../uploads/field-map";
import { intakeQuery } from "./queries";
import { SecretPanel } from "./secret-panel";

interface Link {
  url: string;
}

/** نظام يرسل طلباته بشكله: رابط يضعه فيه، ثم يقول مرة أين كل حقل في طلباته */
export function IntakePage({ id }: { id: number }) {
  const query = useQuery(intakeQuery(id));
  const at = `/keys/${id}/intake`;
  const [isReplacing, setReplacing] = useState(false);
  const [isRemoving, setRemoving] = useState(false);
  const [link, setLink] = useState<string>();
  const open = useSave(() => send<Link>(at));
  const intake = query.data;
  return (
    <PortalPage
      narrow
      title="استقبال الطلبات"
      description="من نظام لا يعرف واجهتنا"
      back={{ href: `/link/${id}`, label: "المفتاح" }}
    >
      {link && (
        <SecretPanel
          title="رابط الاستقبال"
          secret={link}
          use="ضعه في نظامك حيث يطلب عنواناً يرسل إليه الطلبات الجديدة، وقد يسميه Webhook."
          onDone={() => setLink(undefined)}
        />
      )}
      {intake === undefined && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {intake === null && (
        <Panel className="grid gap-4 p-5">
          <h2 className="text-lg">كيف يعمل؟</h2>
          <ol className="grid list-decimal gap-1 ps-5">
            <li>تأخذ رابطاً وتضعه في نظامك.</li>
            <li>يصلنا أول طلب، فتقول لنا أين الهاتف والعنوان والمبلغ فيه.</li>
            <li>بعدها يُضاف كل طلب جديد وحده.</li>
          </ol>
          <FormError error={open.error} />
          <div>
            <Button
              variant="gold"
              busy={open.isPending}
              onClick={() => open.mutate(undefined, { onSuccess: ({ url }) => setLink(url) })}
            >
              أنشئ الرابط
            </Button>
          </div>
        </Panel>
      )}
      {intake && (
        <>
          {intake.lastAt === null ? (
            <Notice tone="warn">
              ننتظر أول طلب. ضع الرابط في نظامك، ثم أرسل منه طلباً واحداً. يظهر هنا خلال ثوانٍ.
            </Notice>
          ) : (
            <Received key={intake.isSaved ? "saved" : intake.lastAt} at={at} intake={intake} />
          )}
          <Panel>
            <PanelTitle>الرابط</PanelTitle>
            <div className="flex flex-wrap gap-2.5 px-5 pb-5">
              <Button variant="secondary" onClick={() => setReplacing(true)}>
                رابط جديد
              </Button>
              <Button variant="danger" onClick={() => setRemoving(true)}>
                أوقف الاستقبال
              </Button>
            </div>
          </Panel>
        </>
      )}
      {isReplacing && (
        <SureDialog<Link>
          path={at}
          title="رابط جديد؟"
          description="الرابط القديم يتوقف الآن، ولا تصلنا طلبات نظامك حتى تضع الجديد مكانه."
          action="أعطني رابطاً جديداً"
          onDone={({ url }) => {
            setReplacing(false);
            setLink(url);
          }}
          onClose={() => setReplacing(false)}
        />
      )}
      {isRemoving && (
        <SureDialog
          path={`${at}/remove`}
          title="إيقاف الاستقبال؟"
          description="لا نستقبل طلبات نظامك بعدها، وتُحذف الطلبات التي تنتظر. ما أُضيف منها يكمل طريقه."
          action="أوقفه"
          onClose={() => setRemoving(false)}
        />
      )}
    </PortalPage>
  );
}

const mapOf = ({ fields }: Intake): FieldMap =>
  Object.fromEntries(fields.map(({ field, path }) => [field, path]));

/** ما وصل من نظامه: يطابق حقوله مرة، ثم يرى ما أُضيف وما لم يُضف ولماذا */
function Received({ at, intake }: { at: string; intake: Intake }) {
  const { isSaved, needed, created, waiting, refused, problems, changed, lastAt } = intake;
  const [fields, setFields] = useState(mapOf(intake));
  const [inThousands, setInThousands] = useState(intake.inThousands);
  const save = useSave(() =>
    send(
      at,
      {
        fields: Object.entries(fields).map(([field, path]) => ({ field, path })),
        inThousands,
      },
      "PUT",
    ),
  );
  const retry = useSave(() => send(`${at}/retry`));
  const matching = (
    <div className="grid gap-4">
      <FieldsMap
        places={intake.paths.map(({ path, sample }) => [path, `${sample} (${path})`])}
        chosen={fields}
        needed={needed}
        none="ليس في طلباتي"
        disabled={save.isPending}
        onChange={setFields}
      />
      {(intake.asksThousands || intake.inThousands) && (
        <CheckLine checked={inThousands} onChange={setInThousands}>
          المبالغ مكتوبة بالألف: 45 في نظامك تعني 45,000
        </CheckLine>
      )}
      <FormError error={save.error} />
      <div>
        <Button
          variant={isSaved ? "secondary" : "gold"}
          busy={save.isPending}
          disabled={missingIn(fields, needed).length > 0}
          onClick={() => save.mutate(undefined)}
        >
          {waiting + refused > 0 ? "احفظ وأضف الطلبات" : "احفظ"}
        </Button>
      </div>
    </div>
  );
  if (!isSaved) {
    return (
      <Panel waiting className="grid gap-4 p-5">
        <div>
          <h2 className="text-lg">هذا طلب من نظامك</h2>
          <p>تأكد أن كل حقل في مكانه، ثم احفظ.</p>
        </div>
        {matching}
      </Panel>
    );
  }
  return (
    <>
      <Panel>
        <PanelTitle>آخر {INTAKE_LIMITS.days} أيام</PanelTitle>
        <Rows>
          <Row
            mark={<Dot tone="good" />}
            title={`أُضيف ${formatNumber(created)}`}
            detail={lastAt && `آخر طلب ${formatMoment(lastAt)}`}
          />
          {waiting > 0 && (
            <Row
              mark={<Dot tone="warn" />}
              title={`ينتظر ${formatNumber(waiting)}`}
              detail="اضغط «أعد المحاولة» لنضيفه"
            />
          )}
        </Rows>
        {waiting + refused > 0 && (
          <div className="grid gap-2 px-5 pb-5">
            <FormError error={retry.error} />
            <div>
              <Button
                variant="primary"
                busy={retry.isPending}
                onClick={() => retry.mutate(undefined)}
              >
                أعد المحاولة
              </Button>
            </div>
          </div>
        )}
      </Panel>
      {refused > 0 && (
        <Sent
          title={`لم يُضف: ${formatNumber(refused)}`}
          about="صحح الطلب في نظامك وأرسله ثانية. وإذا كان السبب عندنا فأعد المحاولة."
          orders={problems}
        />
      )}
      {changed.length > 0 && (
        <Sent
          title="أُعيدت بمبلغ آخر"
          about="الطلب لا يتغير بإعادته. إذا كان المبلغ الجديد هو الصحيح فغيّره من صفحة الطلب."
          orders={changed}
        />
      )}
      <Panel className="px-5 py-2">
        <More label="أين كل حقل في طلباتك">
          <div className="pb-3">{matching}</div>
        </More>
      </Panel>
    </>
  );
}

const Sent = ({
  title,
  about,
  orders,
}: {
  title: string;
  about: string;
  orders: Intake["problems"];
}) => (
  <Panel>
    <PanelTitle>{title}</PanelTitle>
    <p className="px-5 text-muted">{about}</p>
    <Rows>
      {orders.map(({ id, reference, text, name, phone, at }) => (
        <Row
          key={id}
          mark={<Dot tone="bad" />}
          title={reference === null ? "طلب بلا رقم" : `الطلب ${reference}`}
          detail={
            <>
              <span className="block text-ink">{inOrderWords(text)}</span>
              {[name, phone, formatMoment(at)].filter(Boolean).join("، ")}
            </>
          }
        />
      ))}
    </Rows>
  </Panel>
);
