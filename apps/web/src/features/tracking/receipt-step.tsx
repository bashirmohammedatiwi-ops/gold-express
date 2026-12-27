import { useMutation } from "@tanstack/react-query";
import { Button, DigitBoxes, FormError, fieldErrors } from "@/components/ui";
import { downloadFile } from "@/lib/download";
import { formObject } from "@/lib/form";
import { LAST_DIGITS } from "./digits-field";
import { isLinkStopped, Stopped } from "./stopped";
import { TrackFrame } from "./track-frame";
import { type TrackProps, useStep } from "./use-tracking";

const FORM = "receipt";

export function ReceiptStep({ token, shipment }: TrackProps) {
  const { home } = useStep();
  const get = useMutation({
    mutationFn: (body: object) => downloadFile(`/track/${token}/receipt`, { method: "POST", body }),
  });
  const isStopped = shipment.isStopped || isLinkStopped(get.error);
  return (
    <TrackFrame
      shopName={shipment.shopName}
      title="إيصال التسليم"
      below="نتأكد أنك أنت"
      footer={
        <>
          {!isStopped && (
            <Button type="submit" form={FORM} variant="gold" size="main" busy={get.isPending}>
              نزّل الإيصال
            </Button>
          )}
          <Button variant="secondary" size="main" onClick={home}>
            رجوع
          </Button>
        </>
      }
    >
      {isStopped ? (
        <Stopped what="الإيصال" phone={shipment.helpPhone} />
      ) : (
        <form
          id={FORM}
          className="flex flex-col gap-4 rounded-panel bg-panel p-4.5 shadow-ticket"
          onSubmit={(event) => get.mutate(formObject(event))}
        >
          <DigitBoxes {...LAST_DIGITS} length={4} error={fieldErrors(get.error).digits} />
          <FormError error={get.error} />
          {get.isSuccess && <p className="text-good">نزل الإيصال في هاتفك.</p>}
        </form>
      )}
    </TrackFrame>
  );
}
