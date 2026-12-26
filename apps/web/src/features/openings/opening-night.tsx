"use client";

import { can, OPENING_CHECKS, OPENING_STATUS_LABELS, type Opening } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import {
  Badge,
  ButtonLink,
  Dot,
  Headline,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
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
      narrow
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
  const { removedBefore } = opening;
  return (
    <>
      <StepsPanel opening={opening} />
      {removedBefore && (
        <Notice tone="warn">
          قبل هذه حُذفت دفعة للفرع نفسه بعد أن دخلت أرقام الإدارة. حذفها {removedBefore.byName}،{" "}
          {formatMoment(removedBefore.at)}. اسأل عن السبب قبل أن توافق.
        </Notice>
      )}
      {MOVES_BRANCHES.some((permission) => can(me, permission)) && <FilesPanel opening={opening} />}
      <ScansPanel opening={opening} />
      <BoxesPanel opening={opening} />
      <DebtsPanel opening={opening} />
      {isOffice && (
        <>
          <FiguresPanel opening={opening} />
          <CallsPanel opening={opening} />
        </>
      )}
      <FinishPanel opening={opening} />
    </>
  );
}

const StepsPanel = ({ opening: { checks } }: { opening: Opening }) => (
  <Panel>
    <PanelTitle>ما تم وما بقي</PanelTitle>
    <Rows>
      {checks.map(({ code, isOk, detail }) => (
        <Row
          key={code}
          mark={<Dot tone={isOk ? "good" : "warn"} />}
          title={OPENING_CHECKS[code]}
          detail={detail}
          aside={<Badge tone={isOk ? "good" : "warn"}>{isOk ? "تم" : "بقي"}</Badge>}
        />
      ))}
    </Rows>
  </Panel>
);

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
          معه {formatNumber(scans.inFile)} شحنة. وافق عليه {approvedByName}.
        </p>
        <ButtonLink href={`/old-balances?branchId=${branchId}`}>
          كشوف التجار وتصحيح الأرصدة
        </ButtonLink>
      </Panel>
      <FinishPanel opening={opening} />
    </>
  );
}
