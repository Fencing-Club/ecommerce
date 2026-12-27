CREATE TABLE `email_templates` (
	`shop` text NOT NULL,
	`kind` text NOT NULL,
	`subject` text NOT NULL,
	`html` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`shop`, `kind`)
);
--> statement-breakpoint
CREATE TABLE `restock_requests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop` text NOT NULL,
	`product_id` text NOT NULL,
	`variant_id` text NOT NULL,
	`inventory_item_id` text NOT NULL,
	`email` text NOT NULL,
	`status` text DEFAULT 'waiting' NOT NULL,
	`requested_at` integer NOT NULL,
	`claim` text,
	`claimed_at` integer,
	`sent_at` integer,
	`failure` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `restock_requests_shop_variant_email` ON `restock_requests` (`shop`,`variant_id`,`email`);--> statement-breakpoint
CREATE INDEX `restock_requests_shop_status_variant` ON `restock_requests` (`shop`,`status`,`variant_id`,`requested_at`);--> statement-breakpoint
CREATE INDEX `restock_requests_shop_item` ON `restock_requests` (`shop`,`inventory_item_id`);--> statement-breakpoint
CREATE INDEX `restock_requests_shop_email` ON `restock_requests` (`shop`,`email`);--> statement-breakpoint
CREATE TABLE `restock_settings` (
	`shop` text PRIMARY KEY NOT NULL,
	`enabled` integer NOT NULL,
	`minimum_stock` integer NOT NULL,
	`alerts_per_unit` real,
	`hours_between_rounds` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `senders` (
	`shop` text PRIMARY KEY NOT NULL,
	`domain` text NOT NULL,
	`resend_domain_id` text NOT NULL,
	`verified` integer DEFAULT false NOT NULL,
	`from_name` text DEFAULT '' NOT NULL,
	`mailbox` text DEFAULT 'alerts' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `senders_domain_unique` ON `senders` (`domain`);