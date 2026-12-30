"use client";

import { type ComponentProps, useState } from "react";
import { formatNumber } from "@/lib/format";
import { TextField } from "./fields";

/** أقل من هذا يُقرأ بلا فواصل */
const FROM = 1000;

/** مبلغ بالدينار. يُكتب تحته بفواصله، فلا يضيع صفر في رقم طويل */
export function AmountField({ hint, onChange, ...props }: ComponentProps<typeof TextField>) {
  const [typed, setTyped] = useState(props.defaultValue ?? "");
  const amount = Number(props.value ?? typed);
  const written = amount >= FROM && (
    <span className="font-semibold">{formatNumber(amount)} د.ع</span>
  );
  return (
    <TextField
      type="number"
      inputMode="numeric"
      dir="ltr"
      required
      // تمرير الصفحة والمؤشر فوقه كان يغيّر المبلغ المكتوب
      onWheel={(event) => event.currentTarget.blur()}
      {...props}
      hint={
        written && hint ? (
          <>
            {written} <span className="block">{hint}</span>
          </>
        ) : (
          written || hint
        )
      }
      onChange={(event) => {
        setTyped(event.target.value);
        onChange?.(event);
      }}
    />
  );
}
