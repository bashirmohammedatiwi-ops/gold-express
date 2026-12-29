"use client";

import { GOVERNORATES, type OwnCustomerList } from "@dahab/shared";
import { infiniteQueryOptions, keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, LoadMore, Panel, SearchInput, Table, textLink } from "@/components/ui";
import { queryString } from "@/lib/api";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatDate, formatNumber } from "@/lib/format";
import { own } from "../api";
import { useMember } from "../queries";
import { mayAddOrders, NEW_ORDER } from "../shell/nav";
import { PortalPage } from "../shell/page";

const customersQuery = (q: string) =>
  infiniteQueryOptions({
    queryKey: ["own-customers", q],
    queryFn: ({ pageParam }) =>
      own<OwnCustomerList>(`/customer-list${queryString({ q, cursor: pageParam })}`),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });

/** من طلبوا منه: كم مرة، وكم وصلهم، وطلب جديد لأحدهم بضغطة */
export function CustomersPage() {
  const me = useMember();
  const [{ q }] = useFilters("q");
  const { text, setText, settled } = useSearchText(q);
  const query = useInfiniteQuery({
    ...customersQuery(settled),
    placeholderData: keepPreviousData,
  });
  const customers = query.data?.pages.flatMap((page) => page.items) ?? [];
  const mayAdd = mayAddOrders(me);
  return (
    <PortalPage
      title="الزبائن"
      description="من طلبوا منك، والأحدث أولاً"
      download={{ name: "my-customers", filters: { q: settled } }}
    >
      <SearchInput label="اسم الزبون أو هاتفه" value={text} onChange={setText} />
      <Panel>
        {customers.length > 0 && (
          <Table head={["الزبون", "أين", "طلباته", "وصلته", "رجعت", "آخر طلب", ""]}>
            {customers.map((customer) => (
              <tr key={customer.phone}>
                <td className="max-md:flex-1">
                  <b className="font-semibold">{customer.name ?? "بلا اسم"}</b>
                  <span className="block text-xs text-muted">
                    <bdi>{customer.phone}</bdi>
                  </span>
                </td>
                <td>
                  {GOVERNORATES[customer.governorate]}
                  {customer.areaName && `، ${customer.areaName}`}
                </td>
                <td className="tabular-nums">
                  <Link href={`/orders?q=${customer.phone}`} className={textLink}>
                    {formatNumber(customer.orders)}
                  </Link>
                </td>
                <td className="tabular-nums">{formatNumber(customer.arrived)}</td>
                <td className="tabular-nums">{formatNumber(customer.returned)}</td>
                <td>
                  <Link href={`/orders/${customer.lastNumber}`} className={textLink}>
                    {formatDate(customer.lastAt)}
                  </Link>
                </td>
                <td>
                  {mayAdd && (
                    <Link
                      href={`${NEW_ORDER}?like=${customer.lastNumber}`}
                      className={textLink}
                      aria-label={`طلب جديد إلى ${customer.name ?? customer.phone}`}
                    >
                      طلب جديد له
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={customers.length === 0}
          emptyText={
            settled
              ? "لا زبون لك بهذا الاسم أو الرقم."
              : "لا زبون بعد. كل من ترسل له طلباً يظهر هنا وحده."
          }
        />
        <LoadMore query={query} />
      </Panel>
    </PortalPage>
  );
}
