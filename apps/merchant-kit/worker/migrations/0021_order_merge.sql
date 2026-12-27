CREATE TABLE `order_merge_member` (
	`shop` text NOT NULL,
	`source` text NOT NULL,
	`shipment` text NOT NULL,
	PRIMARY KEY(`shop`, `source`),
	FOREIGN KEY (`shipment`) REFERENCES `order_merge_shipment`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `order_merge_policy` (
	`shop` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`active` integer NOT NULL,
	`settings` text NOT NULL,
	`dismissed` text NOT NULL,
	`reviewed` integer NOT NULL,
	`preview` text,
	`last_run` text,
	`queue` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `order_merge_shipment` (
	`id` text PRIMARY KEY NOT NULL,
	`shop` text NOT NULL,
	`version` integer NOT NULL,
	`updated` integer NOT NULL,
	`record` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `merge_by_shop` ON `order_merge_shipment` (`shop`,`updated`);