"use client";

import { WithBranch } from "@/components/with-branch";
import { AreasBoard } from "@/features/dispatch/areas-board";

export default function DispatchAreasPage() {
  return (
    <WithBranch title="توزيع المندوبين على المناطق">
      {(branch) => <AreasBoard branch={branch} />}
    </WithBranch>
  );
}
