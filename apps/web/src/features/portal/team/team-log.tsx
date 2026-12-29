"use client";

import { inOrderWords } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ListState, LoadMore, Panel, Row, Rows } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { PortalPage } from "../shell/page";
import { ownTeamLogQuery } from "./queries";

/** ما فعله كل واحد في حساب التاجر. لصاحب الحساب وحده */
export function TeamLogPage() {
  const query = useInfiniteQuery(ownTeamLogQuery());
  const entries = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <PortalPage
      narrow
      title="ماذا فعل الفريق؟"
      description="الأحدث أولاً"
      back={{ href: "/team", label: "إلى الفريق" }}
      download={{ name: "my-team-log" }}
    >
      <Panel>
        <Rows>
          {entries.map(({ id, at, actorName, title, entityLabel }) => (
            <Row
              key={id}
              title={inOrderWords(title)}
              detail={[actorName ?? "النظام", entityLabel && inOrderWords(entityLabel)]
                .filter(Boolean)
                .join("، ")}
              aside={
                <time dateTime={at} className="text-xs text-muted">
                  {formatMoment(at)}
                </time>
              }
            />
          ))}
        </Rows>
        <ListState query={query} empty={entries.length === 0} emptyText="لا شيء بعد." />
        <LoadMore query={query} />
      </Panel>
    </PortalPage>
  );
}
