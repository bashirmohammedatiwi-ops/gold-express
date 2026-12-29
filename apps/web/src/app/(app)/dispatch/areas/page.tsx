"use client";

import { WithBranch } from "@/components/with-branch";
import { AreasBoard } from "@/features/dispatch/areas-board";

export default function DispatchAreasPage() {
  return (
    <WithBranch title="من يأخذ المناطق">{(branch) => <AreasBoard branch={branch} />}</WithBranch>
  );
}
