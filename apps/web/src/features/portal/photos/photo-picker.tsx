"use client";

import type { Photo } from "@dahab/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { FilePick } from "@/components/file-pick";
import { PhotoStrip } from "@/components/photo-strip";
import { Button, FormError } from "@/components/ui";
import { own } from "../api";
import { shrinkPhoto } from "./shrink";

export const OWN_PHOTOS = "/api/merchant-app/photos";
export const IMAGES = "image/jpeg,image/png,image/webp,image/heic";

/** ما اختاره لطلب مساعدة. تُرسل الصورة حين يختارها، وتُربط به حين يرسله */
export function usePickedPhotos() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const send = useMutation({
    mutationFn: async (file: File) =>
      own<Photo>("/photos", { method: "POST", body: await shrinkPhoto(file) }),
  });
  return {
    photos,
    ids: photos.map(({ id }) => id),
    error: send.error,
    isSending: send.isPending,
    add: (file: File) =>
      send.mutate(file, { onSuccess: (photo) => setPhotos((before) => [...before, photo]) }),
    clear: () => setPhotos([]),
    dropLast: () => setPhotos((before) => before.slice(0, -1)),
  };
}

export function PhotoPicker({
  picked,
  label,
  most = 8,
}: {
  picked: ReturnType<typeof usePickedPhotos>;
  label: string;
  most?: number;
}) {
  const { photos } = picked;
  return (
    <div className="grid gap-2.5">
      <p className="font-semibold">{label}</p>
      <PhotoStrip photos={photos} from={OWN_PHOTOS} />
      <div className="flex flex-wrap gap-2">
        {photos.length < most && (
          <FilePick
            label={photos.length === 0 ? "اختر صورة" : "صورة أخرى"}
            name={label}
            accept={IMAGES}
            busy={picked.isSending}
            onPick={picked.add}
          />
        )}
        {photos.length > 0 && (
          <Button variant="quiet" onClick={picked.dropLast}>
            احذف الأخيرة
          </Button>
        )}
      </div>
      <FormError error={picked.error} />
    </div>
  );
}
