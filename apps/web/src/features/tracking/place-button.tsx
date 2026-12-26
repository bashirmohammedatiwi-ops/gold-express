import { MapPin } from "lucide-react";
import { useState } from "react";
import { Button, FormError, fieldErrors, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { useTrackAction } from "./use-tracking";

const WAIT_MS = 20_000;
/** أرقام الأسباب من المتصفح نفسه */
const REASONS: Record<number, string> = {
  1: "الموقع مغلق لهذه الصفحة. اسمح به من إعدادات المتصفح ثم اضغط مرة ثانية",
  2: "لم يعرف هاتفك مكانه. شغّل الموقع واقترب من النافذة ثم حاول",
  3: "تأخر هاتفك في معرفة مكانه. حاول مرة ثانية",
};

const whereAmI = (): Promise<GeolocationPosition> =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("هذا المتصفح لا يعرف الموقع. افتح الرابط في متصفح الهاتف"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      ({ code }) => reject(new Error(REASONS[code] ?? "تعذر معرفة موقعك")),
      { enableHighAccuracy: true, timeout: WAIT_MS, maximumAge: 0 },
    );
  });

/** موقعه يفتح في خريطة المندوب بدل البحث عن العنوان */
export function PlaceButton({ token, isSent }: { token: string; isSent: boolean }) {
  const [isAgain, setAgain] = useState(false);
  const send = useTrackAction(
    token,
    async () => {
      const { latitude: lat, longitude: lng, accuracy } = (await whereAmI()).coords;
      await api(`/track/${token}/place`, { method: "PUT", body: { lat, lng, accuracy } });
    },
    () => setAgain(false),
  );
  if (isSent && !isAgain) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-panel bg-good-wash px-4.5 py-3 text-good">
        <b>وصل موقعك للمندوب</b>
        <button
          type="button"
          className="min-h-11 font-bold underline"
          onClick={() => setAgain(true)}
        >
          صحّحه
        </button>
      </div>
    );
  }
  const refused = Object.values(fieldErrors(send.error))[0];
  return (
    <>
      <Button
        variant="gold"
        size="main"
        busy={send.isPending}
        onClick={() => send.mutate(undefined)}
      >
        <MapPin aria-hidden className="size-5" />
        أرسل موقعي للمندوب
      </Button>
      {refused ? <Notice tone="bad">{refused}</Notice> : <FormError error={send.error} />}
    </>
  );
}
