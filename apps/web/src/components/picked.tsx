import type { ReactNode } from "react";
import { Button } from "./ui";

/** ما اختير من بحث، ومعه الرجوع إلى البحث */
export const Picked = ({
  name,
  detail,
  onChange,
}: {
  name: string;
  detail: ReactNode;
  onChange: () => void;
}) => (
  <div className="flex items-center justify-between gap-3 rounded-control bg-brand-tint px-4 py-2.5">
    <p>
      <span className="font-semibold">{name}</span>
      <span className="block text-xs text-muted">{detail}</span>
    </p>
    <Button variant="quiet" onClick={onChange}>
      تغيير
    </Button>
  </div>
);
