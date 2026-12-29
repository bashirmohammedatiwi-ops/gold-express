"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { Button, Panel } from "@/components/ui";
import { CarrierUserList } from "@/features/carriers/carrier-users";
import { useCarrierUser } from "./queries";
import { CarrierPage } from "./shell/page";

export function CarrierUsersPage() {
  const { id } = useCarrierUser();
  const [isAdding, setAdding] = useState(false);
  return (
    <CarrierPage
      title="المستخدمون"
      description="من يدخل هذه البوابة من شركتكم"
      actions={
        <Button variant="gold" onClick={() => setAdding(true)}>
          <UserPlus aria-hidden className="size-5" />
          مستخدم جديد
        </Button>
      }
    >
      <Panel className="pt-4">
        <CarrierUserList
          path="/carrier-app/users"
          me={id}
          isAdding={isAdding}
          onAddingClose={() => setAdding(false)}
        />
      </Panel>
    </CarrierPage>
  );
}
