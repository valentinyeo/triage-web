CREATE TABLE `inbox_incident_numbers` (
	`created_at` text NOT NULL,
	`incident_number` integer PRIMARY KEY AUTOINCREMENT,
	`item_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inbox_incident_numbers_item_id_idx` ON `inbox_incident_numbers` (`item_id`);