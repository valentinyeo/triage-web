CREATE TABLE `brief_clients` (
	`slug` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`checked_summary` text NOT NULL,
	`position` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `brief_items` (
	`id` text NOT NULL,
	`run_id` text NOT NULL,
	`section` text NOT NULL,
	`client_slug` text,
	`source` text NOT NULL,
	`account` text NOT NULL,
	`headline` text NOT NULL,
	`detail` text NOT NULL,
	`badge` text,
	`url` text,
	`occurred_at` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY (`run_id`, `id`),
	CONSTRAINT "brief_items_section_check" CHECK("section" IN ('act_now', 'needs_reply', 'client', 'schedule')),
	CONSTRAINT "brief_items_source_check" CHECK("source" IN ('mail', 'slack', 'whatsapp', 'calendar')),
	CONSTRAINT "brief_items_client_slug_check" CHECK(("section" = 'client' AND "client_slug" IS NOT NULL) OR ("section" <> 'client'))
);
--> statement-breakpoint
CREATE TABLE `brief_marks` (
	`item_id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`account` text,
	`defer_until` text,
	`sync_state` text,
	`sync_error` text,
	`updated_at` text NOT NULL,
	CONSTRAINT "brief_marks_kind_check" CHECK("kind" IN ('done', 'defer', 'archive')),
	CONSTRAINT "brief_marks_sync_state_check" CHECK("sync_state" IS NULL OR "sync_state" IN ('queued', 'synced', 'failed')),
	CONSTRAINT "brief_marks_defer_until_check" CHECK(("kind" = 'defer' AND "defer_until" IS NOT NULL) OR ("kind" <> 'defer'))
);
--> statement-breakpoint
CREATE TABLE `brief_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`slot` text NOT NULL,
	`window_start` text NOT NULL,
	`window_end` text NOT NULL,
	`published_at` text NOT NULL,
	`cleared_count` integer NOT NULL,
	`cleared_summary` text NOT NULL,
	`sources_json` text NOT NULL,
	CONSTRAINT "brief_runs_slot_check" CHECK("slot" IN ('morning', 'midday', 'evening', 'manual')),
	CONSTRAINT "brief_runs_cleared_count_check" CHECK("cleared_count" >= 0)
);
--> statement-breakpoint
CREATE INDEX `brief_items_run_position_idx` ON `brief_items` (`run_id`,`position`);
