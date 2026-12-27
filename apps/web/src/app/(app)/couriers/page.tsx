"use client";

import { WithBranch } from "@/components/with-branch";
import { CouriersBoard } from "@/features/couriers/couriers-board";

export default function CouriersPage() {
  return <WithBranch title="المندوبون">{(branch) => <CouriersBoard branch={branch} />}</WithBranch>;
}
