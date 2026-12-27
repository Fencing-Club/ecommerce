CREATE TABLE `delivery_windows` (
	`shop` text NOT NULL,
	`feature` text NOT NULL,
	`until` integer NOT NULL,
	`attempted` integer NOT NULL,
	`failures` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`shop`, `feature`)
);
--> statement-breakpoint
CREATE TABLE `email_identities` (
	`shop` text PRIMARY KEY NOT NULL,
	`profile` text NOT NULL,
	`revision` text NOT NULL
);
