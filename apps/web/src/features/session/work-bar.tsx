"use client";

import { counted, isoDayOf, type Work } from "@dahab/shared";
import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRightLeft, MapPinned } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, Dialog, Notice, Row, Rows } from "@/components/ui";
import { api, RequestError } from "@/lib/api";
import { comingDay, namedDay } from "@/lib/format";
import { meQuery, RARELY } from "@/lib/queries";
import { forgetUnsaved } from "@/lib/unsaved";

type Covered = Work["covers"][number];

const workQuery = queryOptions({
  queryKey: ["me", "work"],
  queryFn: () => api<Work>("/auth/work"),
  staleTime: RARELY,
});

/** يفتح اللوحة من أولها: لا قائمة ولا رقم ولا نموذج من الفرع السابق يبقى أمامه */
function useSwitch() {
  return useMutation({
    mutationFn: (coverId: number | null) => api("/auth/work", { method: "PUT", body: { coverId } }),
    onSuccess: () => {
      forgetUnsaved();
      location.assign("/");
    },
  });
}

/** أعلى كل شاشة لمن يغطي فرعاً: أين يعمل الآن، وزر ينتقل به. لا يظهر لغيره */
export function WorkBar() {
  const { data: me } = useQuery(meQuery);
  // ما فُتحت به هذه الصفحة. إذا تبدّل من نافذة ثانية أو انتهت التغطية فهو يعرف قبل أن يكمل
  const [opened] = useState(me?.cover?.id ?? null);
  const hasBar = me !== undefined && (me.hasCovers || me.cover !== null || opened !== null);
  const work = useQuery({ ...workQuery, enabled: hasBar }).data;
  const move = useSwitch();
  if (!hasBar || !work) return null;
  if ((me.cover?.id ?? null) !== opened) return <Changed work={work} opened={opened} />;

  const now = work.covers.find(({ id }) => id === work.coverId);
  return now ? <Covering now={now} work={work} move={move} /> : <AtHome work={work} move={move} />;
}

type Move = ReturnType<typeof useSwitch>;

const BAR = "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 lg:px-6.5";
const placeOf = ({ roleLabel, branchName }: Covered) => `${branchName} بدور ${roleLabel}`;

function Covering({ now, work, move }: { now: Covered; work: Work; move: Move }) {
  const isLastDay = now.endsOn === isoDayOf(new Date());
  const others = work.covers.filter(({ id, isLive }) => isLive && id !== now.id);
  return (
    <aside aria-label="أين تعمل الآن" className={`${BAR} bg-gold text-on-gold`}>
      <MapPinned aria-hidden className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 basis-56">
        <b>تغطي {placeOf(now)}</b>، {isLastDay ? "وهذا آخر يوم" : `حتى ${namedDay(now.endsOn)}`}.{" "}
        {isLastDay && now.handlesCash
          ? "سلّم ما في صندوقك هنا قبل أن تخرج."
          : "كل ما تفعله الآن لهذا الفرع وحده."}
      </p>
      <span className="flex flex-wrap gap-2">
        {others.length > 0 && <Choose covers={others} move={move} label="فرع آخر" />}
        <Button
          data-opens
          busy={move.isPending}
          onClick={() => move.mutate(null)}
          className="bg-black/12! text-on-gold! hover:bg-black/20!"
        >
          ارجع إلى عملك
        </Button>
      </span>
      <Refused error={move.error} />
    </aside>
  );
}

function AtHome({ work, move }: { work: Work; move: Move }) {
  const live = work.covers.filter(({ isLive }) => isLive);
  const [next] = work.covers;
  if (!next) return null;
  const [only] = live;
  return (
    <aside aria-label="أين تعمل الآن" className={`${BAR} bg-gold-wash text-gold-text`}>
      <ArrowRightLeft aria-hidden className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 basis-56">
        {live.length > 1 ? (
          <>
            <b>تغطي {counted(live.length, "branch", "object")}</b>. أنت الآن في عملك:{" "}
            {work.home.place}.
          </>
        ) : only ? (
          <>
            <b>تغطي {placeOf(only)}</b> حتى {namedDay(only.endsOn)}. أنت الآن في عملك:{" "}
            {work.home.place}.
          </>
        ) : (
          <>
            تبدأ تغطيتك {placeOf(next)} {comingDay(next.startsOn)}.
          </>
        )}
      </p>
      {live.length > 1 ? (
        <Choose covers={live} move={move} label="انتقل إلى فرع" />
      ) : (
        only && (
          <Button data-opens busy={move.isPending} onClick={() => move.mutate(only.id)}>
            انتقل إلى {only.branchName}
          </Button>
        )
      )}
      <Refused error={move.error} />
    </aside>
  );
}

/** أكثر من فرع: يختار أحدها */
function Choose({ covers, move, label }: { covers: Covered[]; move: Move; label: string }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button data-opens variant="secondary" onClick={() => setOpen(true)}>
        {label}
      </Button>
      {isOpen && (
        <Dialog
          title="أين تعمل الآن؟"
          description="ترى فرعاً واحداً كل مرة، بدورك فيه وحده."
          onClose={() => setOpen(false)}
        >
          <Rows>
            {covers.map((cover) => (
              <Row
                key={cover.id}
                title={cover.branchName}
                detail={`${cover.roleLabel}، حتى ${namedDay(cover.endsOn)}`}
                aside={
                  <Button busy={move.isPending} onClick={() => move.mutate(cover.id)}>
                    انتقل
                  </Button>
                }
              />
            ))}
          </Rows>
          <Refused error={move.error} />
        </Dialog>
      )}
    </>
  );
}

function Refused({ error }: { error: Error | null }) {
  if (!error) return null;
  const needsMfa = error instanceof RequestError && error.code === "needs_mfa";
  return (
    <div className="basis-full">
      <Notice tone="bad">
        {error.message}{" "}
        {needsMfa && (
          <Link href="/account" className="font-semibold underline underline-offset-4">
            افتح حسابي
          </Link>
        )}
      </Notice>
    </div>
  );
}

/** ما أمامه فُتح لفرع، وصار يعمل في غيره. لا يكمل عليه، فما فيه ليس لهذا الفرع */
function Changed({ work, opened }: { work: Work; opened: number | null }) {
  const move = useSwitch();
  const now = work.covers.find(({ id }) => id === work.coverId);
  const before = work.covers.find(({ id, isLive }) => id === opened && isLive);
  const isOver = opened !== null && !before;
  const nameOf = (cover: Covered | undefined) => (cover ? cover.branchName : work.home.place);
  return (
    <Dialog
      title={isOver ? "انتهت تغطيتك" : "تبدّل الفرع الذي تعمل فيه"}
      description={
        isOver
          ? "الصفحة أمامك من الفرع الذي كنت تغطيه، ولا يُحفظ منها شيء."
          : "بدّلته من نافذة ثانية. الصفحة أمامك من الفرع السابق، ولا يُحفظ منها شيء."
      }
      dismissable={false}
      onClose={() => undefined}
    >
      <div className="flex flex-wrap justify-end gap-2">
        {!isOver && (
          <Button variant="secondary" busy={move.isPending} onClick={() => move.mutate(opened)}>
            ارجع إلى {nameOf(before)}
          </Button>
        )}
        <Button autoFocus busy={move.isPending} onClick={() => move.mutate(work.coverId)}>
          {now ? `أكمل في ${now.branchName}` : `ارجع إلى عملك: ${work.home.place}`}
        </Button>
      </div>
      <Refused error={move.error} />
    </Dialog>
  );
}
