CREATE TABLE `search_console_connections` (
	`shop` text PRIMARY KEY NOT NULL,
	`refresh_token` text,
	`site_url` text,
	`connected_at` integer NOT NULL,
	`refreshed_at` integer,
	`lost_at` integer
);
--> statement-breakpoint
CREATE TABLE `search_console_impressions` (
	`shop` text NOT NULL,
	`date` text NOT NULL,
	`appearance` text NOT NULL,
	`impressions` integer NOT NULL,
	PRIMARY KEY(`shop`, `date`, `appearance`)
);
--> statement-breakpoint
CREATE TABLE `search_console_inspections` (
	`page_id` integer PRIMARY KEY NOT NULL,
	`inspected_at` integer NOT NULL,
	`index_verdict` text NOT NULL,
	`last_crawl_at` integer,
	`rich_verdict` text,
	FOREIGN KEY (`page_id`) REFERENCES `structured_data_pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `search_console_issues` (
	`page_id` integer NOT NULL,
	`position` integer NOT NULL,
	`type` text NOT NULL,
	`severity` text NOT NULL,
	`message` text NOT NULL,
	PRIMARY KEY(`page_id`, `position`),
	FOREIGN KEY (`page_id`) REFERENCES `search_console_inspections`(`page_id`) ON UPDATE no action ON DELETE cascade
);
