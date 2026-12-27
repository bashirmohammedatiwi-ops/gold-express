"use client";

import { useQuery } from "@tanstack/react-query";
import { ListState, Panel } from "@/components/ui";
import { AssistantSettingsPanel } from "@/features/assistant/settings-panel";
import { CardSettingsPanel } from "@/features/customers/card-settings-panel";
import { ModulePanel } from "@/features/modules/module-panel";
import { modulesQuery } from "@/lib/queries";

/** ما بُني ولا يعمل حتى تشغّله الإدارة، للشركة كلها أو لفرع واحد أولاً */
export default function ModulesPage() {
  const query = useQuery(modulesQuery);
  const modules = query.data ?? [];
  return (
    <>
      {modules.map((module) => (
        <ModulePanel key={module.name} module={module} />
      ))}
      {modules.some(({ name }) => name === "customers") && <CardSettingsPanel />}
      {modules.some(({ name }) => name === "assistant") && <AssistantSettingsPanel />}
      {modules.length === 0 && (
        <Panel>
          <ListState query={query} empty emptyText="لا توجد أقسام اختيارية." />
        </Panel>
      )}
    </>
  );
}
