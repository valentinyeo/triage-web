CREATE TABLE `inbox_corrections` (
	`account` text NOT NULL,
	`chosen_tier` text NOT NULL,
	`created_at` text NOT NULL,
	`headline` text NOT NULL,
	`id` text PRIMARY KEY,
	`item_id` text NOT NULL,
	`predicted_tier` text NOT NULL,
	`rule_id` text,
	`sender` text NOT NULL,
	`source` text NOT NULL,
	CONSTRAINT "inbox_corrections_chosen_tier_check" CHECK("chosen_tier" IN ('now', 'soon', 'fyi', 'noise')),
	CONSTRAINT "inbox_corrections_predicted_tier_check" CHECK("predicted_tier" IN ('now', 'soon', 'fyi', 'noise'))
);
--> statement-breakpoint
CREATE TABLE `inbox_rules` (
	`created_at` text NOT NULL,
	`id` text PRIMARY KEY,
	`label` text NOT NULL,
	`match_key` text NOT NULL,
	`scope` text NOT NULL,
	`tier` text NOT NULL,
	CONSTRAINT "inbox_rules_scope_check" CHECK("scope" IN ('sender', 'channel')),
	CONSTRAINT "inbox_rules_tier_check" CHECK("tier" IN ('now', 'soon', 'fyi', 'noise'))
);
--> statement-breakpoint
CREATE TABLE `inbox_tier_overrides` (
	`account` text NOT NULL,
	`item_id` text PRIMARY KEY,
	`previous_tier` text NOT NULL,
	`sender` text NOT NULL,
	`source` text NOT NULL,
	`tier` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "inbox_tier_overrides_tier_check" CHECK("tier" IN ('now', 'soon', 'fyi', 'noise')),
	CONSTRAINT "inbox_tier_overrides_previous_tier_check" CHECK("previous_tier" IN ('now', 'soon', 'fyi', 'noise'))
);
--> statement-breakpoint
CREATE INDEX `inbox_corrections_created_idx` ON `inbox_corrections` (`created_at`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `inbox_rules_match_key_idx` ON `inbox_rules` (`match_key`);