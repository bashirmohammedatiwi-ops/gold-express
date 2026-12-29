/** طلب في عدة طرود: كل طرد شحنة، ويجمعها رقم أول طرد */
export const MOST_PARCELS = 10;

/** أي شحنة هي من طلبها. كلها null لما أُرسل وحده */
export interface InOrder {
  orderNumber: string | null;
  parcelNo: number | null;
  parcelCount: number | null;
}
export interface ParcelPlace {
  /** رقم أول طرد */
  order: string;
  no: number;
  of: number;
}

export const parcelOf = ({ orderNumber, parcelNo, parcelCount }: InOrder): ParcelPlace | null =>
  orderNumber === null || parcelNo === null || parcelCount === null
    ? null
    : { order: orderNumber, no: parcelNo, of: parcelCount };

/** كما يُطبع على الملصق ويقرؤه الجميع */
export const parcelText = ({ no, of }: Pick<ParcelPlace, "no" | "of">) => `طرد ${no} من ${of}`;
