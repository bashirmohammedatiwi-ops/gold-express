import { PRICE_NOTICE_DAYS } from "@dahab/shared";
import { TextField } from "@/components/ui";
import { isoDate } from "@/lib/format";

/** يوم تبدأ فيه كل أسعار الملف */
export const PriceFileDate = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (day: string) => void;
}) => (
  <TextField
    label="تسري من"
    type="date"
    min={isoDate(1)}
    value={value}
    onChange={(event) => onChange(event.target.value)}
    hint={`اتركه فارغاً لتسري الآن. الرفع يحتاج إشعار التجار قبل ${PRICE_NOTICE_DAYS} يوماً`}
  />
);
