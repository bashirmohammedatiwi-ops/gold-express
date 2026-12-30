"use client";

import {
  CARRIER_USER_JOB_CODES,
  CARRIER_USER_JOBS,
  CARRIER_USER_STATES,
  type CarrierUser,
  type CarrierUserJob,
  type CarrierUserPass,
  type CarrierUserState,
  type CarrierUsers,
  INVITE_HOURS,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { PasswordDialog } from "@/components/password-dialog";
import { RadioCards } from "@/components/radio-cards";
import {
  Badge,
  Button,
  CopyButton,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  ListState,
  Notice,
  TextField,
  type Tone,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** من يعمل بلا شارة، والشارة لمن يحتاج انتباهاً */
const TONES: Partial<Record<CarrierUserState, Tone>> = {
  ...{ invited: "warn", expired: "warn", stopped: "neutral" },
};
type Person = Pick<CarrierUser, "fullName" | "phone">;
type Welcomed = Person & { password: string | null };

/**
 * من يدخل بوابة شركة توصيل. يقرؤها موظفنا من ملف الشركة، ومديرها من بوابتها:
 * القائمة واحدة، ويختلف المسار وحده.
 */
export function CarrierUserList({
  path,
  me,
  isAdding,
  onAddingClose,
}: {
  /** بعد ‎/api‎ */
  path: string;
  /** من يقرأ، إذا كان منهم. لا يوقف نفسه */
  me?: string;
  isAdding: boolean;
  onAddingClose: () => void;
}) {
  const query = useQuery({ queryKey: [path], queryFn: () => api<CarrierUsers>(path) });
  const [welcomed, setWelcomed] = useState<Welcomed>();
  const users = query.data?.items ?? [];
  const { address, codeFrom } = query.data ?? {};
  return (
    <>
      <div className="grid gap-4 px-5 pb-4 empty:hidden">
        {address === null && (
          <Notice tone="warn">
            لم يُضبط عنوان البوابة على الخادم بعد، فلا يستطيع أحد دخولها. اطلبه من مدير النظام.
          </Notice>
        )}
        {welcomed?.password === null && (
          <Notice tone="good">
            أضفنا {welcomed.fullName}. يفتح البوابة خلال {INVITE_HOURS} ساعة ويكتب رقمه، فيصله رمز
            ويختار كلمة سره.
          </Notice>
        )}
        {address && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            عنوان البوابة <bdi dir="ltr">{address}</bdi>
            <CopyButton text={address} />
          </p>
        )}
      </div>
      {users.length > 0 && (
        <ul className="divide-y divide-line">
          {users.map((user) => (
            <UserRow key={user.id} user={user}>
              {user.id !== me && (
                <UserActions
                  path={`${path}/${user.id}`}
                  user={user}
                  byMessage={codeFrom === "message"}
                  onWelcome={setWelcomed}
                />
              )}
            </UserRow>
          ))}
        </ul>
      )}
      <ListState
        query={query}
        empty={users.length === 0}
        emptyText="لا أحد يدخل البوابة بعد. ابدأ بمديرها، ثم يضيف هو من يعمل معه."
      />
      {isAdding && (
        <AddDialog
          path={path}
          isFirst={users.length === 0}
          onAdded={(added) => {
            onAddingClose();
            setWelcomed(added);
          }}
          onClose={onAddingClose}
        />
      )}
      {welcomed && welcomed.password !== null && (
        <PasswordDialog
          name={welcomed.fullName}
          phone={welcomed.phone}
          password={welcomed.password}
          onClose={() => setWelcomed(undefined)}
        />
      )}
    </>
  );
}

function UserRow({
  user: { fullName, phone, job, state, lastSeenAt, addedByName },
  children,
}: {
  user: CarrierUser;
  children: ReactNode;
}) {
  const tone = TONES[state];
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
      <div className="min-w-0 flex-1 basis-44">
        <p className="flex flex-wrap items-center gap-2">
          <b>{fullName}</b>
          {tone && <Badge tone={tone}>{CARRIER_USER_STATES[state]}</Badge>}
        </p>
        <p className="text-sm">
          {CARRIER_USER_JOBS[job].label}، <bdi dir="ltr">{phone}</bdi>
        </p>
        <p className="text-xs text-muted">
          {lastSeenAt ? `آخر دخول ${formatMoment(lastSeenAt)}` : `أضافه ${addedByName}`}
        </p>
      </div>
      {children}
    </li>
  );
}

function UserActions({
  path,
  user: { fullName, phone, state },
  byMessage,
  onWelcome,
}: {
  path: string;
  user: CarrierUser;
  /** من يعمل يغير كلمته بنفسه برمز يصل هاتفه */
  byMessage: boolean;
  onWelcome: (welcomed: Welcomed) => void;
}) {
  const [isStopping, setStopping] = useState(false);
  const again = useSave(() => api<CarrierUserPass>(`${path}/again`, { method: "POST" }));
  return (
    <>
      <FormError error={again.error} />
      {!(byMessage && state === "working") && (
        <Button
          variant="secondary"
          busy={again.isPending}
          aria-label={`${AGAIN[state]}: ${fullName}`}
          onClick={() =>
            again.mutate(undefined, {
              onSuccess: ({ temporaryPassword: password }) =>
                onWelcome({ fullName, phone, password }),
            })
          }
        >
          {AGAIN[state]}
        </Button>
      )}
      {state !== "stopped" && (
        <Button variant="quiet" aria-label={`أوقف ${fullName}`} onClick={() => setStopping(true)}>
          أوقفه
        </Button>
      )}
      {isStopping && (
        <StopDialog path={`${path}/stop`} name={fullName} onClose={() => setStopping(false)} />
      )}
    </>
  );
}

/** يدخل من جديد بكلمة أو رمز جديد. الزر واحد، واسمه بحسب حال من أمامه */
const AGAIN: Record<CarrierUserState, string> = {
  working: "كلمة سر جديدة",
  invited: "ادعه من جديد",
  expired: "ادعه من جديد",
  stopped: "أعده للعمل",
};

function AddDialog({
  path,
  isFirst,
  onAdded,
  onClose,
}: {
  path: string;
  /** أول من يدخل مديرها، فغيره لا يضيف أحداً */
  isFirst: boolean;
  onAdded: (welcomed: Welcomed) => void;
  onClose: () => void;
}) {
  const [job, setJob] = useState<CarrierUserJob | undefined>(isFirst ? "manager" : undefined);
  const save = useSave((person: Person) =>
    api<CarrierUserPass>(path, { method: "POST", body: { ...person, job } }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="مستخدم جديد" onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const { fullName = "", phone = "" } = formObject(event);
          const person = { fullName, phone };
          save.mutate(person, {
            onSuccess: ({ temporaryPassword }) =>
              onAdded({ ...person, password: temporaryPassword }),
          });
        }}
      >
        <TextField label="اسمه" name="fullName" required minLength={2} error={errors.fullName} />
        <TextField
          label="رقم موبايله، يدخل به"
          name="phone"
          type="tel"
          dir="ltr"
          placeholder="0770 123 4567"
          required
          error={errors.phone}
        />
        <RadioCards
          title="ما عمله؟"
          name="job"
          options={CARRIER_USER_JOB_CODES.map((value) => ({ value, ...CARRIER_USER_JOBS[value] }))}
          chosen={job}
          onChoose={setJob}
          error={errors.job}
        />
        <FormActions save={save} label="أضفه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function StopDialog({ path, name, onClose }: { path: string; name: string; onClose: () => void }) {
  const save = useSave(() => api(path, { method: "POST" }));
  return (
    <Dialog
      title={`إيقاف ${name}؟`}
      description="يخرج من كل أجهزته الآن. يبقى ما سجله باسمه، ويمكن أن يعود."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}
      >
        <FormActions save={save} label="أوقفه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
