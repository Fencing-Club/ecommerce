CREATE TABLE `structured_data_checks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop` text NOT NULL,
	`trigger` text NOT NULL,
	`status` text DEFAULT 'running' NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`origin` text,
	`theme_name` text,
	`theme_id` text,
	`embed_on` integer,
	`wrong_password` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `structured_data_checks_shop_started` ON `structured_data_checks` (`shop`,`started_at`);--> statement-breakpoint
CREATE TABLE `structured_data_finding_scripts` (
	`finding_id` integer NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`finding_id`, `position`),
	FOREIGN KEY (`finding_id`) REFERENCES `structured_data_findings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `structured_data_finding_sources` (
	`finding_id` integer NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`app` text,
	`value` text,
	`currency` text,
	PRIMARY KEY(`finding_id`, `position`),
	FOREIGN KEY (`finding_id`) REFERENCES `structured_data_findings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `structured_data_findings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`page_id` integer NOT NULL,
	`rule` text NOT NULL,
	`source_key` text NOT NULL,
	`opened_at` integer NOT NULL,
	`closed_at` integer,
	FOREIGN KEY (`page_id`) REFERENCES `structured_data_pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `structured_data_findings_page` ON `structured_data_findings` (`page_id`,`closed_at`);--> statement-breakpoint
CREATE TABLE `structured_data_ignores` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop` text NOT NULL,
	`rule` text NOT NULL,
	`source_key` text NOT NULL,
	`page_id` integer,
	`ignored_by` text DEFAULT '' NOT NULL,
	`ignored_at` integer NOT NULL,
	FOREIGN KEY (`page_id`) REFERENCES `structured_data_pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `structured_data_ignores_shop` ON `structured_data_ignores` (`shop`);--> statement-breakpoint
CREATE TABLE `structured_data_page_checks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`check_id` integer NOT NULL,
	`page_id` integer NOT NULL,
	`outcome` text DEFAULT 'pending' NOT NULL,
	`checked_at` integer,
	FOREIGN KEY (`check_id`) REFERENCES `structured_data_checks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`page_id`) REFERENCES `structured_data_pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `structured_data_page_checks_check_page` ON `structured_data_page_checks` (`check_id`,`page_id`);--> statement-breakpoint
CREATE INDEX `structured_data_page_checks_page` ON `structured_data_page_checks` (`page_id`,`checked_at`);--> statement-breakpoint
CREATE TABLE `structured_data_pages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop` text NOT NULL,
	`path` text NOT NULL,
	`kind` text NOT NULL,
	`title` text,
	`image_url` text,
	`resource_id` text,
	`first_seen_at` integer NOT NULL,
	`last_checked_at` integer,
	`removed_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `structured_data_pages_shop_path` ON `structured_data_pages` (`shop`,`path`);--> statement-breakpoint
CREATE TABLE `structured_data_scripts` (
	`page_id` integer NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`app` text,
	`body` text NOT NULL,
	PRIMARY KEY(`page_id`, `position`),
	FOREIGN KEY (`page_id`) REFERENCES `structured_data_pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `structured_data_settings` (
	`shop` text PRIMARY KEY NOT NULL,
	`alerts` integer DEFAULT true NOT NULL,
	`alert_email` text,
	`storefront_password` text,
	`time_zone` text DEFAULT 'UTC' NOT NULL,
	`last_alert_at` integer
);
--> statement-breakpoint
CREATE TABLE `structured_data_theme_publishes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop` text NOT NULL,
	`theme_id` text NOT NULL,
	`theme_name` text NOT NULL,
	`published_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `structured_data_theme_publishes_shop` ON `structured_data_theme_publishes` (`shop`,`published_at`);