import { useMutation } from "@tanstack/react-query";
import { Button, FormError, fieldErrors } from "@/components/ui";
import { downloadFile } from "@/lib/download";
import { formObject } from "@/lib/form";
import { DigitsField } from "./digits-field";
import { isLinkStopped, Stopped } from "./stopped";
import { TrackFrame } from "./track-frame";
import { type TrackProps, useStep } from "./use-tracking";

export function ReceiptStep({ token, shipment }: TrackProps) {
  const { home } = useStep();
  const get = useMutation({
    mutationFn: (body: object) => downloadFile(`/track/${token}/receipt`, { method: "POST", body }),
  });
  const isStopped = shipment.isStopped || isLinkStopped(get.error);
  return (
    <TrackFrame
      eyebrow={`طلبك من ${shipment.shopName}`}
      title="إيصال التسليم"
      footer={
        <Button variant="quiet" size="main" className="w-full" onClick={home}>
          ارجع إلى شحنتك
        </Button>
      }
    >
      {isStopped ? (
        <Stopped what="الإيصال" phone={shipment.helpPhone} />
      ) : (
        <form
          className="card flex flex-col gap-4 p-4.5"
          onSubmit={(event) => get.mutate(formObject(event))}
        >
          <DigitsField error={fieldErrors(get.error).digits} />
          <FormError error={get.error} />
          <Button type="submit" size="main" busy={get.isPending}>
            نزّل الإيصال
          </Button>
          {get.isSuccess && <p className="text-good">نزل الإيصال في هاتفك.</p>}
        </form>
      )}
    </TrackFrame>
  );
}
