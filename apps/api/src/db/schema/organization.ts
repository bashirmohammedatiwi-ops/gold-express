/** الشركة: أقاليم وفروع ومحطات */
import { GOVERNORATE_CODES, STATION_KINDS } from "@dahab/shared";
import { boolean, index, integer, pgTable, text, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns.ts";

export const regions = pgTable("regions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const branches = pgTable(
  "branches",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    code: text("code").notNull().unique(),
    name: text("name").notNull().unique(),
    governorate: text("governorate", { enum: GOVERNORATE_CODES }).notNull(),
    regionId: integer("region_id").references(() => regions.id),
    phone: text("phone"),
    /** جرّبه مدير الفرع. null يعني لم يُجرَّب، فيظهر للمندوب رقم المحافظة المعروف */
    emergencyPhone: text("emergency_phone"),
    address: text("address"),
    isActive: boolean("is_active").notNull().default(true),
    /** لا يزال على النظام القديم: يستلم ويسلّم هنا ما طرفه الآخر فرع انتقل، لا غيره */
    isHandoverOnly: boolean("is_handover_only").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("branches_region_idx").on(t.regionId)],
);

/** المحطة نقطة استلام أو مركز فرز تابع لفرع. لا تحاسب أحداً */
export const stations = pgTable(
  "stations",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    branchId: integer("branch_id")
      .notNull()
      .references(() => branches.id),
    name: text("name").notNull(),
    kind: text("kind", { enum: STATION_KINDS }).notNull(),
    address: text("address"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("stations_branch_name").on(t.branchId, t.name),
    // هدف المفتاح المركب الذي يضمن أن محطة الموظف من فرعه نفسه
    unique("stations_id_branch").on(t.id, t.branchId),
  ],
);
