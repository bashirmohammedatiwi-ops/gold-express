/** يوم النقد: ما يحدث قبل السادسة صباحاً يخص الليلة السابقة */
import { isoDayOf } from "@dahab/shared";

const NIGHT_HOURS = 6;

export const workingDay = (): string => isoDayOf(new Date(Date.now() - NIGHT_HOURS * 3_600_000));
/** أول لحظة في يوم النقد الحالي */
export const dayStart = (): Date => new Date(`${workingDay()}T0${NIGHT_HOURS}:00:00+03:00`);
