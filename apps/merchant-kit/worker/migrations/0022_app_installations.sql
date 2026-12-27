CREATE TABLE `app_installations` (
	`shop` text NOT NULL,
	`client_id` text NOT NULL,
	`erasing` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`shop`, `client_id`)
);
