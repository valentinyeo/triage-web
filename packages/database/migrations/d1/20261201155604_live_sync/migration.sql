CREATE TABLE `live_actions` (
	`action_id` text NOT NULL UNIQUE,
	`item_id` text NOT NULL,
	`kind` text NOT NULL,
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	CONSTRAINT "live_actions_kind_check" CHECK("kind" IN ('archive', 'defer'))
);
--> statement-breakpoint
CREATE TABLE `live_marks` (
	`item_id` text PRIMARY KEY,
	`seq` integer NOT NULL,
	CONSTRAINT `fk_live_marks_seq_live_actions_seq_fk` FOREIGN KEY (`seq`) REFERENCES `live_actions`(`seq`)
);
