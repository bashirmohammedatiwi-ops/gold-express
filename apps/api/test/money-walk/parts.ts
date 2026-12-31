/** ما تتبادله خطوات اليوم: من يطلب، وماذا يطلب، وأين يتحرك النقد */
import type { BranchWork } from "../branch-work.ts";
import type { Device } from "../merchant-app.ts";
import type { Person } from "../world.ts";
import type { Walk } from "./walk.ts";

export interface Employee extends Person {
  name: string;
  cookie: string;
  /** null من الإدارة العامة */
  branchId: number | null;
}
export interface Shop {
  id: number;
  storeId: number;
  owner: Device;
}
export type Answer = Awaited<ReturnType<BranchWork["call"]>>;
/** أين تغيّر النقد وبكم: صندوق، أو جيب مندوب، أو طريق */
export type Moves = [place: string, change: number][];
export interface Request {
  by: Employee;
  path: string;
  body?: object;
}
export interface Try extends Request {
  /** ما يتحرك من النقد إذا قُبل. تُحسب مرة واحدة ولو قُبل الطلب مرتين */
  moves?: (answer: Answer) => Moves | Promise<Moves>;
  /** ليس من حقه الآن، فيجب أن يُرفض */
  isForbidden?: boolean;
}
/** خطوة واحدة من شخص. null إذا لا شيء يُفعل الآن، أو تمّت كلها داخلها */
export type Step = (walk: Walk) => Promise<Try | null>;

export const boxOf = (branchId: number | null, userId: string | null) =>
  `box ${branchId ?? 0} ${userId}`;
export const pocketOf = (userId: string | null) => `pocket ${userId}`;
export const roadOf = (userId: string | null) => `road ${userId}`;
export const NOTE = "سبب مكتوب";

export interface Parcel {
  number: string;
  id: number;
  status: string;
  direction: string;
  cash: number;
  fee: number;
  holder: string | null;
  shop: number;
  pieces: number;
}
export interface TransferRow {
  id: number;
  kind: "remit" | "fund" | "handover";
  status: string;
  sender: string | null;
  receiver: string | null;
  required: number | null;
  sent: number | null;
  own: number | null;
  counted: number | null;
}
export interface CheckRow {
  id: number;
  owner: string;
  branch: number | null;
  expected: number;
  counted: number;
}
