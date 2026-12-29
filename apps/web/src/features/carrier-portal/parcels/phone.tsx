import { textLink } from "@/components/ui";

/** يُضغط فيتصل */
export const Phone = ({ number }: { number: string }) => (
  <a href={`tel:${number}`} className={textLink}>
    <bdi dir="ltr">{number}</bdi>
  </a>
);
