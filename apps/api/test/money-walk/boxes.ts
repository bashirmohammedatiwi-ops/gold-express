/** جرد الصناديق، ومعه من غاب، وما أُلغي، وإنهاء يوم الفرع */
import { notesOf } from "@dahab/shared";
import { boxOf, type CheckRow, type Moves, NOTE, type Step } from "./parts.ts";

export const checkBox: Step = async ({
  w,
  cashiers,
  managers,
  admins,
  treasurers,
  region,
  everyone,
  one,
  roll,
  fromBox,
}) => {
  const open = await one<CheckRow>(
    `select id, owner_id as owner, branch_id as branch, expected::int as expected, counted::int as counted
     from box_checks where closed_at is null order by md5(id::text || $1::text) limit 1`,
    [roll.below(1_000_000)],
  );
  if (open && roll.chance(0.6)) {
    const by =
      everyone.find(({ id }) => id === open.owner && roll.chance(0.6)) ??
      roll.pick([...managers, ...cashiers]);
    const box = boxOf(open.branch, open.owner);
    const fixed: Moves = [[box, open.counted - open.expected]];
    if (roll.chance(0.6))
      return {
        ...{ by, path: `box-checks/${open.id}/accept`, body: { note: NOTE } },
        moves: () => fixed,
      };
    const takesCash = roll.chance(0.5);
    return {
      ...{ by, path: `box-checks/${open.id}/witness`, body: { takesCash, note: NOTE } },
      moves: () =>
        takesCash
          ? [...fixed, [box, -open.counted], [boxOf(open.branch, by.id), open.counted]]
          : fixed,
    };
  }
  if (roll.chance(0.3)) {
    const done = await one<CheckRow>(
      `select id, owner_id as owner, branch_id as branch, expected::int as expected, counted::int as counted
       from box_checks where closed_at is not null order by id desc limit 1`,
    );
    if (!done) return null;
    const by = roll.pick([...managers, ...cashiers, region, ...admins]);
    return {
      ...{ by, path: `box-checks/${done.id}/undo`, body: { note: NOTE } },
      moves: () => [[boxOf(done.branch, done.owner), done.expected - done.counted]],
    };
  }
  if (roll.chance(0.3)) {
    const [by, away] = [roll.pick(managers), roll.pick(cashiers)];
    return {
      ...{ by, path: "absent-boxes" },
      body: {
        ...{ ownerId: away.id, branchId: w.basra.id },
        notes: notesOf(roll.count(await fromBox(away))),
      },
    };
  }
  const by = roll.pick([...cashiers, ...managers, ...treasurers]);
  return {
    ...{ by, path: "box-checks" },
    body: { notes: notesOf(roll.count(await fromBox(by))) },
  };
};

export const closeBranch: Step = async ({ w, managers, roll }) => ({
  ...{ by: roll.pick(managers), path: "branch-days" },
  body: { branchId: w.basra.id, note: null },
});
