import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const LiveActions = sqliteTable(
  "live_actions",
  {
    actionId: text("action_id").notNull().unique(),
    itemId: text("item_id").notNull(),
    kind: text("kind").notNull(),
    seq: integer("seq").primaryKey({ autoIncrement: true }),
  },
  (table) => [
    check(
      "live_actions_kind_check",
      sql`${table.kind} IN ('archive', 'defer')`
    ),
  ]
);

export const LiveMarks = sqliteTable("live_marks", {
  itemId: text("item_id").primaryKey().notNull(),
  seq: integer("seq")
    .notNull()
    .references(() => LiveActions.seq),
});
