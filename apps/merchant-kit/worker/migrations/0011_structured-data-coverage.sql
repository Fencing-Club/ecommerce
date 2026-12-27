ALTER TABLE `search_console_connections` ADD `scope` text;--> statement-breakpoint
ALTER TABLE `search_console_impressions` ADD `scope` text;--> statement-breakpoint
ALTER TABLE `search_console_inspections` ADD `scope` text;--> statement-breakpoint
ALTER TABLE `structured_data_checks` ADD `discovery` text;--> statement-breakpoint
ALTER TABLE `structured_data_pages` ADD `last_attempt_at` integer;--> statement-breakpoint
ALTER TABLE `structured_data_pages` ADD `template` text;--> statement-breakpoint
ALTER TABLE `structured_data_pages` ADD `seen_in` integer;--> statement-breakpoint
CREATE INDEX `structured_data_pages_rotation` ON `structured_data_pages` (`shop`,`removed_at`,`last_attempt_at`,`id`);--> statement-breakpoint
ALTER TABLE `structured_data_settings` ADD `password_origin` text;