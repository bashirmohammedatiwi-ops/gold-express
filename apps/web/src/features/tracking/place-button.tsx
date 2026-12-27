import { MapPin } from "lucide-react";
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
export function PlaceButton({ token, onSent }: { token: string; onSent: () => void }) {
  const send = useTrackAction(
    token,
    async () => {
      const { latitude: lat, longitude: lng, accuracy } = (await whereAmI()).coords;
      await api(`/track/${token}/place`, { method: "PUT", body: { lat, lng, accuracy } });
    },
    onSent,
  );
  const refused = Object.values(fieldErrors(send.error))[0];
  return (
    <>
      {refused ? <Notice tone="bad">{refused}</Notice> : <FormError error={send.error} />}
      <Button
        variant="gold"
        size="main"
        busy={send.isPending}
        onClick={() => send.mutate(undefined)}
      >
        <MapPin aria-hidden className="size-5" />
        أرسل موقعي للمندوب
      </Button>
    </>
  );
}
