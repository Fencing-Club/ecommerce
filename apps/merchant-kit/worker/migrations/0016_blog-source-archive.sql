CREATE TABLE `blog_cleanup_usage` (
	`installation` text PRIMARY KEY NOT NULL,
	`day` integer NOT NULL,
	`calls` integer NOT NULL,
	FOREIGN KEY (`installation`) REFERENCES `blog_workspaces`(`installation`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `blog_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`installation` text NOT NULL,
	`source` text NOT NULL,
	`owner` text NOT NULL,
	`url` text NOT NULL,
	`cycle` integer NOT NULL,
	`kind` text NOT NULL,
	`state` text NOT NULL,
	`due` integer DEFAULT 0 NOT NULL,
	`ticket` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`cursor` integer DEFAULT 0 NOT NULL,
	`reason` text,
	`last_modified` text,
	`etag` text,
	`title` text,
	`excerpt` text,
	`raw` text,
	`body` text,
	`version` text,
	`vector` text,
	`indexed` integer DEFAULT false NOT NULL,
	`bytes` integer DEFAULT 0 NOT NULL,
	`updated` integer,
	`model` text,
	`cost` real DEFAULT 0 NOT NULL,
	`trace` text,
	FOREIGN KEY (`installation`) REFERENCES `blog_workspaces`(`installation`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `blog_document_dispatch` ON `blog_documents` (`installation`,`source`,`state`,`due`);--> statement-breakpoint
CREATE INDEX `blog_document_cycle` ON `blog_documents` (`installation`,`source`,`cycle`);