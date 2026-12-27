"use client";

import {
  type CompanyGoodsFile,
  can,
  GOODS_REPAY_WAYS,
  GOODS_STEPS,
  type GoodsRepayWay,
  type GoodsStep,
} from "@dahab/shared";
import { useState } from "react";
import { ChoiceNoteDialog } from "@/components/note-dialog";
import { RadioCards } from "@/components/radio-cards";
import { AmountField, Dialog, FormActions, fieldErrors, Notice, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { ProposeGoodsDialog } from "./propose-goods-dialog";

interface Props {
  goods: CompanyGoodsFile;
  onClose: () => void;
}
const pathOf = ({ id }: CompanyGoodsFile) => `/company-goods/${id}/steps`;
const aboutOf = ({ merchantName, number }: CompanyGoodsFile) => `${merchantName}، الشحنة ${number}`;

export function GoodsStepDialog({ step, ...props }: Props & { step: GoodsStep }) {
  switch (step) {
    case "propose":
      return <ProposeGoodsDialog {...props} />;
    case "sell":
      return <SellDialog {...props} />;
    case "give_back":
      return <GiveBackDialog {...props} />;
    case "hand_over":
      return <HandOverDialog {...props} />;
    default:
      return <WriteDialog {...props} step={step} />;
  }
}

/** ماذا يحدث بعد الخطوة، وما يُكتب معها */
const WRITES = {
  receive: {
    effect: "تصير في مخزنك وبعهدتك حتى يصدر فيها قرار.",
    question: "كيف وصلت، وكم قطعة؟",
  },
  approve: {
    effect: "ينفذه غيرك: المحاسب يستلم ثمنها، أو المخزن يتلفها.",
    question: "لماذا توافق؟",
  },
  refuse: { effect: "تبقى في المخزن، ويُقترح لها غيره.", question: "لماذا ترفض؟" },
  cancel: { effect: "تعود بلا قرار، ولتاجرها أن يطلبها من جديد.", question: "لماذا يُلغى؟" },
  destroy: {
    effect: "لا رجوع عنها. تبقى مفتوحة حتى يوقّع المحضر شخص من خارج الفرع.",
    question: "أين أُتلفت وكيف؟",
  },
  witness: {
    effect: "تشهد أنك رأيت المحضر وصوره وأنها أُتلفت كما كُتب.",
    question: "على ماذا اعتمدت في شهادتك؟",
  },
  charge_carrier: {
    effect: "تُحسب قيمتها في حساب شركة التوصيل. إذا وصلت بعدها فهي لها.",
    question: "ماذا قالت الشركة؟",
  },
  write_off: {
    effect: "نتوقف عن انتظارها وتبقى كلفتها علينا. إذا وصلت يستلمها المخزن.",
    question: "أين بحثتم، ومن سألتم؟",
  },
} as const;

const WriteDialog = ({ step, goods, onClose }: Props & { step: keyof typeof WRITES }) => (
  <ChoiceNoteDialog
    path={pathOf(goods)}
    body={{ step }}
    title={GOODS_STEPS[step]}
    description={aboutOf(goods)}
    {...WRITES[step]}
    action="أؤكد"
    onClose={onClose}
  >
    {() => null}
  </ChoiceNoteDialog>
);

function SellDialog({ goods, onClose }: Props) {
  const price = goods.decision?.price ?? 0;
  const save = useSave(({ amount, ...buyer }: Record<string, string>) =>
    api(pathOf(goods), {
      method: "POST",
      body: { step: "sell", ...buyer, amount: Number(amount) },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={GOODS_STEPS.sell} description={aboutOf(goods)} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <Notice tone="neutral">
          يدخل الثمن صندوقك الآن. لا يشتريها موظف أو مندوب عندنا ولا قريب له.
        </Notice>
        <TextField label="اسم المشتري" name="buyerName" required error={errors.buyerName} />
        <TextField
          label="هاتفه"
          name="buyerPhone"
          type="tel"
          dir="ltr"
          required
          error={errors.buyerPhone}
        />
        <AmountField
          label="استلمت منه، د.ع"
          name="amount"
          min={price}
          defaultValue={price}
          hint={`السعر المقرر ${formatNumber(price)}. أقل منه يحتاج قراراً جديداً`}
          error={errors.amount}
        />
        <FormActions save={save} label="استلمت الثمن" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** تاجرها يعيد ما دفعناه كاملاً قبل أن تخرج */
function GiveBackDialog({ goods, onClose }: Props) {
  const me = useMe();
  const ways = (Object.keys(GOODS_REPAY_WAYS) as GoodsRepayWay[]).filter((way) =>
    can(me, way === "cash" ? "cash.receive" : "compensations.approve"),
  );
  const [way, setWay] = useState(ways.length === 1 ? ways[0] : undefined);
  return (
    <ChoiceNoteDialog
      path={pathOf(goods)}
      body={{ step: "give_back", way }}
      title={GOODS_STEPS.give_back}
      description={aboutOf(goods)}
      effect={`يعيد إلينا ${formatNumber(goods.cost)} د.ع كاملة، ثم تعود إليه بضاعته.`}
      question="متى طلبها، وكيف؟"
      action="أعاد المبلغ"
      onClose={onClose}
    >
      {(errors) => (
        <>
          <RadioCards
            title="كيف أعاد المبلغ؟"
            name="way"
            options={ways.map((value) => ({ value, label: GOODS_REPAY_WAYS[value] }))}
            chosen={way}
            onChoose={setWay}
            error={errors.way}
          />
          {goods.kind === "leftover" && (
            <TextField
              label="من استلم القطع؟"
              name="receiverName"
              required
              error={errors.receiverName}
            />
          )}
        </>
      )}
    </ChoiceNoteDialog>
  );
}

function HandOverDialog({ goods, onClose }: Props) {
  const save = useSave((fields: Record<string, string>) =>
    api(pathOf(goods), { method: "POST", body: { step: "hand_over", ...fields } }),
  );
  return (
    <Dialog title={GOODS_STEPS.hand_over} description={aboutOf(goods)} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <Notice tone="neutral">دفعت الشركة قيمتها كلها، فالبضاعة لها.</Notice>
        <TextField
          label="من استلمها من الشركة؟"
          name="receiverName"
          required
          error={fieldErrors(save.error).receiverName}
        />
        <FormActions save={save} label="سلّمتها" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
