CREATE TABLE `restock_deliveries` (
	`message` text PRIMARY KEY NOT NULL,
	`shop` text NOT NULL,
	`request_id` integer NOT NULL,
	`signup` integer NOT NULL,
	`submitted` integer NOT NULL,
	`delivered` integer,
	`bounced` integer,
	`reason` text,
	FOREIGN KEY (`request_id`) REFERENCES `restock_requests`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `delivery_shop` ON `restock_deliveries` (`shop`,`submitted`);--> statement-breakpoint
CREATE INDEX `delivery_request` ON `restock_deliveries` (`request_id`);--> statement-breakpoint
CREATE TABLE `restock_checks` (
	`shop` text PRIMARY KEY NOT NULL,
	`history` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `restock_rounds` (
	`shop` text NOT NULL,
	`variant_id` text NOT NULL,
	`market` text NOT NULL,
	`run` text NOT NULL,
	`status` text NOT NULL,
	`approved` text NOT NULL,
	`submitted` integer NOT NULL,
	`stock` integer,
	`started` integer NOT NULL,
	`updated` integer NOT NULL,
	`groups` text NOT NULL,
	`rule` text NOT NULL,
	`manual` integer NOT NULL,
	PRIMARY KEY(`shop`, `variant_id`, `market`)
);
--> statement-breakpoint
ALTER TABLE `restock_requests` ADD `country` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `restock_requests` ADD `source` text;--> statement-breakpoint
ALTER TABLE `restock_requests` ADD `reviewed` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `restock_requests` ADD `attempted_at` integer;--> statement-breakpoint
ALTER TABLE `restock_settings` ADD `review` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `restock_settings` ADD `minimums` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `restock_settings` ADD `markets` text DEFAULT '{}' NOT NULL;