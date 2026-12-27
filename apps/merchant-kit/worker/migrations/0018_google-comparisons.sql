CREATE TABLE `google_selections` (
	`shop` text NOT NULL,
	`service` text NOT NULL,
	`session` text NOT NULL,
	`ticket` text,
	`state` text,
	`verifier` text,
	`expires` integer NOT NULL,
	`status` text NOT NULL,
	`refresh_token` text,
	PRIMARY KEY(`shop`, `service`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `google_selections_session_unique` ON `google_selections` (`session`);--> statement-breakpoint
CREATE UNIQUE INDEX `google_selections_ticket_unique` ON `google_selections` (`ticket`);--> statement-breakpoint
CREATE UNIQUE INDEX `google_selections_state_unique` ON `google_selections` (`state`);--> statement-breakpoint
CREATE TABLE `merchant_accounts` (
	`shop` text PRIMARY KEY NOT NULL,
	`generation` text NOT NULL,
	`refresh_token` text,
	`scope` text NOT NULL,
	`account` text NOT NULL,
	`name` text NOT NULL,
	`market` text NOT NULL,
	`active` text,
	`updated_at` integer,
	`job` text,
	`cursor` text,
	`lease` text,
	`due` integer,
	`attempts` integer DEFAULT 0 NOT NULL,
	`failure` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `merchant_accounts_generation_unique` ON `merchant_accounts` (`generation`);--> statement-breakpoint
CREATE INDEX `merchant_due` ON `merchant_accounts` (`due`);--> statement-breakpoint
CREATE TABLE `merchant_cursors` (
	`generation` text NOT NULL,
	`job` text NOT NULL,
	`cursor` text NOT NULL,
	PRIMARY KEY(`generation`, `job`, `cursor`),
	FOREIGN KEY (`generation`) REFERENCES `merchant_accounts`(`generation`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `merchant_listings` (
	`generation` text NOT NULL,
	`job` text NOT NULL,
	`offer` text NOT NULL,
	`variant` text,
	`data` text NOT NULL,
	PRIMARY KEY(`generation`, `job`, `offer`),
	FOREIGN KEY (`generation`) REFERENCES `merchant_accounts`(`generation`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `merchant_variant` ON `merchant_listings` (`generation`,`job`,`variant`);