"use client";

import {
  can,
  counted,
  OPENING_CHECKS,
  OPENING_STATUS_LABELS,
  type Opening,
  type OpeningCheckCode,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import {
  ButtonLink,
  Dot,
  Headline,
  ListState,
  More,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { MOVES_BRANCHES } from "@/lib/nav-tabs";
import { openingQuery } from "@/lib/opening-queries";
import { useMe } from "@/lib/queries";
import { BoxesPanel } from "./boxes-panel";
import { CallsPanel } from "./calls-panel";
import { DebtsPanel } from "./debts-panel";
import { FiguresPanel } from "./figures-panel";
import { FilesPanel } from "./files-panel";
import { FinishPanel } from "./finish-panel";
import { ScansPanel } from "./scans-panel";

/** ليلة نقل فرع: ما تم وما بقي، ثم عمل كل طرف. كلٌّ يرى خطواته وحدها */
export function OpeningNight({ id, back }: { id: number; back?: { href: string; label: string } }) {
  const query = useQuery(openingQuery(id));
  const { data: opening } = query;
  if (!opening) {
    return (
      <Page narrow title="نقل الفرع" {...(back && { back })}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const { status, branchName, checks } = opening;
  const isOpen = status === "draft" || status === "signed";
  return (
    <Page
      {...(isOpen ? { work: true } : { narrow: true })}
      title={`نقل ${branchName}`}
      description={OPENING_STATUS_LABELS[status]}
      {...(back && { back })}
      {...(isOpen && {
        header: (
          <Headline
            value={`${checks.filter(({ isOk }) => isOk).length} من ${checks.length}`}
            label="خطوة تمت"
          />
        ),
      })}
    >
      {isOpen ? <Night opening={opening} /> : <Ended opening={opening} />}
    </Page>
  );
}

function Night({ opening }: { opening: Opening }) {
  const me = useMe();
  const isOffice = me.scope === "company";
  const seesFiles = MOVES_BRANCHES.some((permission) => can(me, permission));
  const { removedBefore } = opening;
  return (
    <div className="lap grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-5 xl:sticky xl:top-5 xl:order-last">
        <StepsPanel
          opening={opening}
          places={placesOf(seesFiles, isOffice, opening.calls.length > 0)}
        />
        {removedBefore && (
          <Notice tone="warn">
            قبل هذه حُذفت دفعة للفرع نفسه بعد أن دخلت أرقام الإدارة. حذفها {removedBefore.byName}،{" "}
            {formatMoment(removedBefore.at)}. اسأل عن السبب قبل أن توافق.
          </Notice>
        )}
        <FinishPanel opening={opening} />
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        {seesFiles && <FilesPanel opening={opening} />}
        <ScansPanel opening={opening} />
        <BoxesPanel opening={opening} />
        <DebtsPanel opening={opening} />
        {isOffice && (
          <>
            <FiguresPanel opening={opening} />
            <CallsPanel opening={opening} />
          </>
        )}
      </div>
    </div>
  );
}

type Places = Partial<Record<OpeningCheckCode, string>>;

/** بطاقة كل خطوة عند من يراها. التوقيع بجانب الخطوات نفسها، فلا رابط له */
const placesOf = (seesFiles: boolean, isOffice: boolean, hasCalls: boolean): Places => ({
  ...{ scanned: "#scans", counted: "#boxes" },
  ...(seesFiles && { files: "#files", merchants: "#files" }),
  ...(isOffice && { figures: "#figures" }),
  // قائمة الاتصالات تظهر بعد أرقام الإدارة
  ...(hasCalls && { calls: "#calls" }),
});

/** ما بقي أولاً، ويُنزل إلى بطاقته. وما تم سطر واحد يُفتح */
function StepsPanel({ opening: { checks }, places }: { opening: Opening; places: Places }) {
  const left = checks.filter(({ isOk }) => !isOk);
  const done = checks.filter(({ isOk }) => isOk);
  return (
    <Panel>
      <PanelTitle>{left.length > 0 ? "ما بقي" : "تمت كل الخطوات"}</PanelTitle>
      <Rows>
        {left.map(({ code, detail }) => (
          <Row
            key={code}
            mark={<Dot tone="warn" />}
            title={OPENING_CHECKS[code].todo}
            detail={detail}
            href={places[code]}
          />
        ))}
      </Rows>
      {done.length > 0 && (
        <div className="px-5 pb-3">
          <More label={`ما تم (${done.length})`}>
            {done.map(({ code }) => (
              <p key={code} className="flex items-center gap-3">
                <Dot tone="good" />
                {OPENING_CHECKS[code].done}
              </p>
            ))}
          </More>
        </div>
      )}
    </Panel>
  );
}

function Ended({ opening }: { opening: Opening }) {
  const { status, branchId, branchName, approvedAt, approvedByName, scans, cancelReason } = opening;
  if (status === "cancelled") {
    return (
      <Notice tone="warn">أُلغي هذا النقل، ورجع الفرع إلى القديم. السبب: {cancelReason}</Notice>
    );
  }
  return (
    <>
      <Panel className="flex flex-col items-start gap-4 p-5">
        <p className="text-lg">
          انتقل {branchName} إلى النظام الجديد{approvedAt && `، ${formatMoment(approvedAt)}`}. دخلت
          معه {counted(scans.inFile, "shipment")}. وافق عليه {approvedByName}.
        </p>
        <ButtonLink href={`/old-balances?branchId=${branchId}`}>
          كشوف التجار وتصحيح الأرصدة
        </ButtonLink>
      </Panel>
      <FinishPanel opening={opening} />
    </>
  );
}
