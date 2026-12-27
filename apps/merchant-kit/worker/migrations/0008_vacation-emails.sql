CREATE TABLE `vacation_emails` (
	`vacation_id` integer NOT NULL,
	`order_id` text NOT NULL,
	`order_name` text NOT NULL,
	`sent_at` integer NOT NULL,
	PRIMARY KEY(`vacation_id`, `order_id`),
	FOREIGN KEY (`vacation_id`) REFERENCES `vacations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `vacation_emails_vacation_sent` ON `vacation_emails` (`vacation_id`,`sent_at`);--> statement-breakpoint
CREATE TABLE `vacations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`shop` text NOT NULL,
	`starts_on` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vacations_shop_starts_on` ON `vacations` (`shop`,`starts_on`);