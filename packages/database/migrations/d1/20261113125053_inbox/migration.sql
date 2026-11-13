CREATE TABLE `actions` (
	`account` text NOT NULL,
	`at` text NOT NULL,
	`kind` text NOT NULL,
	`label` text,
	`thread_id` text NOT NULL,
	CONSTRAINT `actions_pk` PRIMARY KEY(`kind`, `account`, `thread_id`),
	CONSTRAINT "actions_kind_check" CHECK("kind" IN ('archive', 'label')),
	CONSTRAINT "actions_label_check" CHECK(("kind" = 'label' AND "label" IS NOT NULL) OR ("kind" = 'archive' AND "label" IS NULL))
);
--> statement-breakpoint
CREATE TABLE `inbox_items` (
	`account` text NOT NULL,
	`band` text NOT NULL,
	`category` text NOT NULL,
	`confidence` real NOT NULL,
	`id` text PRIMARY KEY,
	`last_message_at` text NOT NULL,
	`needs_reply` real NOT NULL,
	`noise` real NOT NULL,
	`score` real NOT NULL,
	`sender` text NOT NULL,
	`source` text NOT NULL,
	`subject` text NOT NULL,
	`thread_id` text NOT NULL,
	`unread` integer,
	`url` text NOT NULL,
	`why` text NOT NULL,
	CONSTRAINT "inbox_items_band_check" CHECK("band" IN ('likely', 'sure', 'unsure')),
	CONSTRAINT "inbox_items_category_check" CHECK("category" IN ('meeting', 'money', 'newsletter_promo', 'notification', 'person_waiting', 'product_alert', 'receipt', 'security'))
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`account` text NOT NULL,
	`body` text NOT NULL,
	`position` integer NOT NULL,
	`sender` text NOT NULL,
	`sent_at` text NOT NULL,
	`source` text NOT NULL,
	`thread_id` text NOT NULL,
	CONSTRAINT `messages_pk` PRIMARY KEY(`source`, `account`, `thread_id`, `position`)
);
--> statement-breakpoint
CREATE TABLE `rank_archive` (
	`account` text NOT NULL,
	`at` text NOT NULL,
	`last_message_at` text NOT NULL,
	`thread_id` text NOT NULL,
	CONSTRAINT `rank_archive_pk` PRIMARY KEY(`account`, `thread_id`)
);
--> statement-breakpoint
CREATE TABLE `rank_defer` (
	`account` text NOT NULL,
	`at` text NOT NULL,
	`mark` text NOT NULL,
	`thread_id` text NOT NULL,
	`until` text NOT NULL,
	CONSTRAINT `rank_defer_pk` PRIMARY KEY(`account`, `thread_id`)
);
--> statement-breakpoint
CREATE TABLE `rank_label` (
	`account` text NOT NULL,
	`at` text NOT NULL,
	`label` text NOT NULL,
	`thread_id` text NOT NULL,
	CONSTRAINT `rank_label_pk` PRIMARY KEY(`account`, `thread_id`),
	CONSTRAINT "rank_label_label_check" CHECK("label" IN ('now', 'soon', 'fyi', 'noise'))
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`cost_usd` real NOT NULL,
	`error` text,
	`id` text PRIMARY KEY,
	`stage` text,
	`state` text NOT NULL,
	CONSTRAINT "runs_state_check" CHECK("state" IN ('failed', 'ok'))
);
--> statement-breakpoint
CREATE TABLE `source_health` (
	`account` text NOT NULL,
	`reason` text,
	`source` text NOT NULL,
	`state` text NOT NULL,
	CONSTRAINT `source_health_pk` PRIMARY KEY(`source`, `account`),
	CONSTRAINT "source_health_state_check" CHECK("state" IN ('failed', 'ok'))
);
--> statement-breakpoint
CREATE TABLE `todos` (
	`account` text NOT NULL,
	`body` text,
	`deliverable` real,
	`id` text PRIMARY KEY,
	`last_message_at` text NOT NULL,
	`sender` text NOT NULL,
	`source` text NOT NULL,
	`subject` text NOT NULL,
	`thread_id` text NOT NULL,
	`url` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `topic_members` (
	`account` text NOT NULL,
	`act` real NOT NULL,
	`body` text,
	`due` text,
	`importance` integer NOT NULL,
	`is_new` integer NOT NULL,
	`know` real NOT NULL,
	`last_message_at` text NOT NULL,
	`position` integer NOT NULL,
	`score` real NOT NULL,
	`sender` text NOT NULL,
	`source` text NOT NULL,
	`subject` text NOT NULL,
	`thread_id` text NOT NULL,
	`topic_id` text NOT NULL,
	`turn` text NOT NULL,
	`urgency` integer NOT NULL,
	`url` text NOT NULL,
	CONSTRAINT `topic_members_pk` PRIMARY KEY(`topic_id`, `position`),
	CONSTRAINT "topic_members_turn_check" CHECK("turn" IN ('me', 'seen', 'them'))
);
--> statement-breakpoint
CREATE TABLE `topic_summaries` (
	`due` text NOT NULL,
	`new_value` text NOT NULL,
	`next_action` text NOT NULL,
	`topic_id` text PRIMARY KEY,
	`what` text NOT NULL,
	`who_waits` text NOT NULL,
	`why_now` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `topic_summary_people` (
	`item` integer NOT NULL,
	`name` text NOT NULL,
	`position` integer NOT NULL,
	`said` text NOT NULL,
	`topic_id` text NOT NULL,
	CONSTRAINT `topic_summary_people_pk` PRIMARY KEY(`topic_id`, `position`)
);
--> statement-breakpoint
CREATE TABLE `topic_summary_sources` (
	`item` integer NOT NULL,
	`position` integer NOT NULL,
	`topic_id` text NOT NULL,
	CONSTRAINT `topic_summary_sources_pk` PRIMARY KEY(`topic_id`, `position`)
);
--> statement-breakpoint
CREATE TABLE `topics` (
	`account` text NOT NULL,
	`act` real,
	`band` text,
	`case_ref` text,
	`category` text,
	`confidence` real,
	`due` text,
	`due_why` text,
	`id` text PRIMARY KEY,
	`importance` integer,
	`know` real,
	`last_message_at` text NOT NULL,
	`mine` real,
	`needs_reply` real,
	`noise` real,
	`score` real NOT NULL,
	`sender` text NOT NULL,
	`source` text NOT NULL,
	`subject` text NOT NULL,
	`tag` text NOT NULL,
	`thread_id` text NOT NULL,
	`turn` text,
	`unread` integer,
	`urgency` integer,
	`url` text NOT NULL,
	`why` text,
	CONSTRAINT "topics_band_check" CHECK("band" IN ('likely', 'sure', 'unsure')),
	CONSTRAINT "topics_category_check" CHECK("category" IN ('meeting', 'money', 'newsletter_promo', 'notification', 'person_waiting', 'product_alert', 'receipt', 'security')),
	CONSTRAINT "topics_turn_check" CHECK("turn" IN ('me', 'seen', 'them'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inbox_items_thread_idx` ON `inbox_items` (`source`,`account`,`thread_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `todos_thread_idx` ON `todos` (`source`,`account`,`thread_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `topics_thread_idx` ON `topics` (`source`,`account`,`thread_id`);