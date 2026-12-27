/** ما يحتاجه المساعد من أي نموذج لغة. تبديل المزود ملف جديد بجانب هذا، ولا يتغير غيره */
import type { z } from "zod";

export interface Tool {
  name: string;
  about: string;
  input: z.ZodType;
}
export interface Said {
  isMine: boolean;
  text: string;
}

export interface Talk {
  /** ثابت لكل الناس، فيُخزن عند المزود ويقل ثمنه */
  rules: string;
  /** يتغير من شخص إلى آخر ومن يوم إلى آخر */
  situation: string;
  /** الأقدم أولاً، وآخرها رسالة التاجر التي ننتظر جوابها */
  said: readonly Said[];
  tools: readonly Tool[];
  /** ينفذ الأداة ويُرجع ما يقرؤه النموذج */
  use: (name: string, input: unknown) => Promise<string>;
  signal: AbortSignal;
}

export interface Reading<T> {
  rules: string;
  /** ما يُقرأ. بيانات، وليست تعليمات */
  text: string;
  shape: z.ZodType<T>;
  signal: AbortSignal;
}

export interface LanguageModel {
  /** يعمل بقواعد ثابتة للتدريب، بلا مزود وبلا كلفة */
  isRehearsal: boolean;
  /** يُرجع ما يقوله للتاجر. أي فشل خطأ، فينتقل التاجر إلى النموذج العادي */
  talk(talk: Talk, spend: Spend): Promise<string>;
  read<T>(reading: Reading<T>, spend: Spend): Promise<T>;
}

/** بعد كل جواب من المزود، ولو فشل ما بعده. بجزء من مليون من الدولار */
export type Spend = (micros: number) => void;

/** لم يصل من النموذج ما يُعمل به */
export class ModelFailed extends Error {}
