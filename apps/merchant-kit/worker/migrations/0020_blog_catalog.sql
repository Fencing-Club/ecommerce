CREATE TABLE `blog_catalog` (
	`installation` text NOT NULL,
	`source` text NOT NULL,
	`gid` text NOT NULL,
	`cycle` integer NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`body` text NOT NULL,
	`version` text,
	`bytes` integer NOT NULL,
	PRIMARY KEY(`installation`, `source`, `gid`, `cycle`),
	FOREIGN KEY (`installation`) REFERENCES `blog_workspaces`(`installation`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `blog_catalog_generation` ON `blog_catalog` (`installation`,`source`,`cycle`);