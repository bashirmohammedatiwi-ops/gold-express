"use client";

import type { EvidencePhoto, Photo } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { formatMoment } from "@/lib/format";
import { Dialog, Notice } from "./ui";

/** من أين يقرؤها موظفونا. وللتاجر عنوانه */
const STAFF_PHOTOS = "/api/photos";

/** متى التُقطت، فصورة قديمة ليست دليلاً على اليوم */
const whenOf = ({ takenAt, sentAt }: Photo) =>
  takenAt
    ? `التُقطت ${formatMoment(takenAt)}`
    : `من صور الهاتف، ولا يُعرف متى التُقطت. وصلت ${formatMoment(sentAt)}`;

/** صورة التاجر وحدها قد تتكرر في طلب آخر، وما يصوّره المندوب لا */
type Shown = Photo & Partial<Pick<EvidencePhoto, "alsoInTicket">>;

/** صورة واحدة كبيرة */
export const PhotoDialog = ({
  title,
  description,
  photo,
  from = STAFF_PHOTOS,
  onClose,
}: {
  title: string;
  description: string;
  photo: Photo;
  from?: string | undefined;
  onClose: () => void;
}) => (
  <Dialog title={title} description={description} onClose={onClose}>
    {/* biome-ignore lint/performance/noImgElement: صورة خاصة تحتاج الجلسة */}
    <img
      src={`${from}/${photo.id}?size=full`}
      alt={title}
      className="h-[60dvh] w-full rounded-control bg-sand object-contain"
    />
  </Dialog>
);

/** كيف كان الطرد قبل أن يتحرك، صوّره التاجر أو موظف الفرع، ليُقارن بما وصل */
export const PackedPhotos = ({ photos }: { photos: Photo[] }) =>
  photos.length > 0 && (
    <section className="grid gap-2">
      <h3 className="font-semibold">صُوّرت قبل أن نستلمها</h3>
      <PhotoStrip photos={photos} label="صور البضاعة" />
    </section>
  );

/** صور صغيرة في صف، والضغط على واحدة يفتحها كبيرة */
export function PhotoStrip({
  photos,
  label = "الصور",
  isPaper = false,
  from = STAFF_PHOTOS,
}: {
  photos: Shown[];
  from?: string;
  label?: string;
  /** ورقة يجب أن تُقرأ قبل القرار: أكبر، واسمها تحتها */
  isPaper?: boolean;
}) {
  const [opened, setOpened] = useState<number>();
  const photo = opened === undefined ? undefined : photos[opened];
  if (photos.length === 0) return null;
  const others = [...new Set(photos.flatMap(({ alsoInTicket }) => alsoInTicket ?? []))];
  return (
    <>
      <ul aria-label={label} className="flex flex-wrap gap-3">
        {photos.map((one, index) => (
          <li key={one.id}>
            <button
              type="button"
              className={`block overflow-hidden rounded-control border border-line bg-sand ${isPaper ? "size-32" : "size-24"}`}
              onClick={() => setOpened(index)}
            >
              {/* biome-ignore lint/performance/noImgElement: صورة خاصة تحتاج الجلسة، ومصغّرة من السيرفر */}
              <img
                src={`${from}/${one.id}?size=small`}
                alt={`الصورة ${index + 1}`}
                className="size-full object-cover"
              />
            </button>
          </li>
        ))}
      </ul>
      {isPaper && <p className="text-sm text-muted">{label}، اضغط لتكبيرها</p>}
      {others.length > 0 && (
        <Notice tone="warn">
          وصلت الصورة نفسها من التاجر مع طلب آخر. قارن بينهما قبل القرار:
          {others.map((id) => (
            <Link key={id} href={`/tickets/${id}`} className="ms-2 font-bold text-link underline">
              الطلب {id}
            </Link>
          ))}
        </Notice>
      )}
      {photo && opened !== undefined && (
        <PhotoDialog
          title={`الصورة ${opened + 1} من ${photos.length}`}
          description={whenOf(photo)}
          photo={photo}
          from={from}
          onClose={() => setOpened(undefined)}
        />
      )}
    </>
  );
}
