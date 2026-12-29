"use client";

import {
  GOVERNORATES,
  INVITE_HOURS,
  inOrderWords,
  JOBS,
  type Team,
  type TeamMember,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PasswordDialog } from "@/components/password-dialog";
import {
  Badge,
  Button,
  FormError,
  ListState,
  Menu,
  MenuButton,
  Notice,
  Panel,
  type Tone,
  textLink,
} from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { SureDialog } from "../shell/sure-dialog";
import { MemberDialog } from "./member-dialog";
import { ownTeamQuery } from "./queries";

interface Given {
  name: string;
  phone: string;
  password: string;
}

/** من يعمل في المتجر، وما يستطيعه كل واحد بجملة */
export function TeamPage() {
  const query = useQuery(ownTeamQuery);
  const isOwner = useCan("account.own");
  const team = query.data;
  const [isAdding, setAdding] = useState(false);
  const [given, setGiven] = useState<Given>();
  const [invited, setInvited] = useState<string>();
  return (
    <PortalPage
      title="الفريق"
      description="من يعمل معك، وماذا يستطيع"
      download={{ name: "my-team" }}
      actions={
        team &&
        team.jobs.length > 0 && (
          <Button variant="gold" onClick={() => setAdding(true)}>
            <UserPlus aria-hidden className="size-5" />
            موظف جديد
          </Button>
        )
      }
    >
      {invited && (
        <Notice tone="good">
          دعونا {invited}. يفتح هذه البوابة أو التطبيق برقمه، ويقبل الدعوة خلال {INVITE_HOURS} ساعة.
        </Notice>
      )}
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
        {team && (
          <ul className="divide-y divide-line">
            {team.members.map((member) => (
              <MemberRow key={member.id} member={member} team={team} onPassword={setGiven} />
            ))}
          </ul>
        )}
      </Panel>
      {isOwner && (
        <p>
          <Link href="/team/log" className={textLink}>
            ماذا فعل الفريق؟
          </Link>
        </p>
      )}
      {isAdding && team && (
        <MemberDialog
          team={team}
          onAdded={({ temporaryPassword }, who) => {
            setAdding(false);
            if (temporaryPassword) setGiven({ ...who, password: temporaryPassword });
            else setInvited(who.name);
          }}
          onClose={() => setAdding(false)}
        />
      )}
      {given && (
        <PasswordDialog {...given} afterwards="ثم يقبل دعوتك" onClose={() => setGiven(undefined)} />
      )}
    </PortalPage>
  );
}

/** من يعمل بلا شارة: كلهم يعملون، والشارة لمن يحتاج انتباهاً */
const STATES: Partial<Record<TeamMember["state"], { label: string; tone: Tone }>> = {
  invited: { label: "لم يدخل بعد", tone: "warn" },
  invite_ended: { label: "انتهت دعوته", tone: "warn" },
  stopped: { label: "متوقف", tone: "neutral" },
};
const STOPPED: Record<NonNullable<TeamMember["stopReason"]>, string> = {
  team: "أوقفته أنت أو مدير متجرك",
  support: "أوقفناه نحن بطلب منكم",
  idle: "توقف وحده لأنه لم يدخل منذ مدة",
};

function MemberRow({
  member,
  team,
  onPassword,
}: {
  member: TeamMember;
  team: Team;
  onPassword: (given: Given) => void;
}) {
  const [isEditing, setEditing] = useState(false);
  const [isStopping, setStopping] = useState(false);
  const step = useSave((path: "resume" | "invite") => send(`/team/${member.id}/${path}`));
  const password = useSave(() =>
    send<{ temporaryPassword: string }>(`/team/${member.id}/password`),
  );
  const { fullName, phone, job, state, stopReason, stores, allStores, canText, lastSeenAt } =
    member;
  const { governorates } = member;
  const badge = STATES[state];
  const isWaiting = state === "invited" || state === "invite_ended";
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4">
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex flex-wrap items-center gap-2">
          <b className="text-lg">{fullName}</b>
          {badge && <Badge tone={badge.tone}>{badge.label}</Badge>}
        </p>
        <p className="font-semibold">
          {JOBS[job].label}
          {!allStores && team.stores.length > 1 && `، ${stores.map(({ name }) => name).join("، ")}`}
          {governorates.length > 0 &&
            `، لمحافظات: ${governorates.map((code) => GOVERNORATES[code]).join("، ")}`}
        </p>
        <p className="text-sm text-muted">
          {stopReason ? STOPPED[stopReason] : job !== "owner" && inOrderWords(canText)}
        </p>
        <p className="text-xs text-muted">
          <bdi dir="ltr">{phone}</bdi>
          {lastSeenAt && ` · آخر دخول ${formatMoment(lastSeenAt)}`}
        </p>
        <FormError error={step.error ?? password.error} />
      </div>
      {member.canManage && state === "stopped" && (
        <Button variant="secondary" busy={step.isPending} onClick={() => step.mutate("resume")}>
          أعده للعمل
        </Button>
      )}
      {member.canManage && state !== "stopped" && (
        <Menu
          label="تغيير"
          className="inline-flex h-11 items-center gap-2 rounded-control bg-brand-tint px-4 font-bold text-link hover:brightness-95"
        >
          <MenuButton onPick={() => setEditing(true)}>غيّر عمله أو صلاحياته</MenuButton>
          {isWaiting && team.codeFrom === "message" && (
            <MenuButton onPick={() => step.mutate("invite")}>أعد الدعوة</MenuButton>
          )}
          {team.codeFrom === "app" && (
            <MenuButton
              onPick={() =>
                password.mutate(undefined, {
                  onSuccess: ({ temporaryPassword }) =>
                    onPassword({ name: fullName, phone, password: temporaryPassword }),
                })
              }
            >
              أعطه كلمة سر جديدة
            </MenuButton>
          )}
          <MenuButton onPick={() => setStopping(true)}>
            {isWaiting ? "ألغِ الدعوة" : "أوقفه الآن"}
          </MenuButton>
        </Menu>
      )}
      {isEditing && (
        <MemberDialog
          team={team}
          member={member}
          onAdded={() => setEditing(false)}
          onClose={() => setEditing(false)}
        />
      )}
      {isStopping && (
        <SureDialog
          path={`/team/${member.id}/stop`}
          title={isWaiting ? `إلغاء دعوة ${member.fullName}؟` : `إيقاف ${member.fullName}؟`}
          description={
            isWaiting
              ? "لا يستطيع أن يدخل بها بعد الآن."
              : "يخرج من كل أجهزته فوراً. يبقى ما سجله، وتستطيع أن تعيده."
          }
          action={isWaiting ? "ألغها" : "أوقفه"}
          onClose={() => setStopping(false)}
        />
      )}
    </li>
  );
}
