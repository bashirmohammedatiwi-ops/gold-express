/** ما أُخبر به صاحب التطبيق، وما قرأه منه. يكتبه كل تغيّر في القاعدة: انظر 0143 */
import { type NoticeList, noticeText } from "@dahab/shared";
import { and, desc, eq, isNull, lt, lte, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { notices } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";

/** التاجر وموظفوه بعضويتهم، فمن يعمل عند تاجرين له صندوق عند كل منهما. والمندوب بحسابه */
export type Reader = { member: Member } | { actor: Actor };

export class NoticesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(reader: Reader, cursor: number | undefined): Promise<NoticeList> {
    return this.#as(reader, async (tx) => {
      const rows = await tx
        .select()
        .from(notices)
        .where(and(shownTo(reader), cursor ? lt(notices.id, cursor) : undefined))
        .orderBy(desc(notices.id))
        .limit(PAGE + 1);
      const { items, nextCursor } = pageOf(rows, ({ id }) => id);
      return {
        items: items.map(({ id, at, kind, data, about, readAt }) => ({
          ...{ id, at: at.toISOString(), isRead: readAt !== null },
          ...noticeText(kind, data, about),
        })),
        nextCursor,
        unread: await unreadOf(tx, reader),
      };
    });
  }

  unread(reader: Reader): Promise<number> {
    return this.#as(reader, (tx) => unreadOf(tx, reader));
  }

  /** ما ليس له لا يتغير ولا يُقال إنه موجود */
  read(reader: Reader, { id, andOlder }: { id: number; andOlder: boolean }): Promise<number> {
    return this.#as(reader, async (tx) => {
      await tx
        .update(notices)
        .set({ readAt: new Date() })
        .where(
          and(
            shownTo(reader),
            isNull(notices.readAt),
            andOlder ? lte(notices.id, id) : eq(notices.id, id),
          ),
        );
      return unreadOf(tx, reader);
    });
  }

  #as<T>(reader: Reader, run: (tx: Tx) => Promise<T>): Promise<T> {
    return "member" in reader
      ? this.#db.asMember(reader.member, run)
      : this.#db.asActor(reader.actor, run);
  }
}

/** صاحب الحساب لا يرى ما ينتظر موظفه أولاً حتى يحين وقته */
const shownTo = (reader: Reader): SQL | undefined =>
  and(
    "member" in reader
      ? eq(notices.memberId, reader.member.id)
      : eq(notices.userId, reader.actor.id),
    lte(notices.at, sql`now()`),
  );
const unreadOf = (tx: Tx, reader: Reader): Promise<number> =>
  tx.$count(notices, and(shownTo(reader), isNull(notices.readAt)));
