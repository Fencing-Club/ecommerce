CREATE TABLE `blog_workspaces` (
	`shop` text PRIMARY KEY NOT NULL,
	`installation` text NOT NULL,
	`version` integer NOT NULL,
	`due` integer,
	`paused` integer NOT NULL,
	`manifest` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `blog_workspaces_installation_unique` ON `blog_workspaces` (`installation`);--> statement-breakpoint
CREATE INDEX `blog_due` ON `blog_workspaces` (`paused`,`due`);