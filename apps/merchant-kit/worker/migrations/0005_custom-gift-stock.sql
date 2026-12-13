CREATE TABLE `custom_gift_stock` (
	`shop` text NOT NULL,
	`gift_id` text NOT NULL,
	`in_stock` integer NOT NULL,
	PRIMARY KEY(`shop`, `gift_id`)
);
--> statement-breakpoint
CREATE TABLE `custom_gift_takes` (
	`shop` text NOT NULL,
	`order_id` text NOT NULL,
	`gift_id` text NOT NULL,
	PRIMARY KEY(`shop`, `order_id`, `gift_id`),
	FOREIGN KEY (`shop`,`gift_id`) REFERENCES `custom_gift_stock`(`shop`,`gift_id`) ON UPDATE no action ON DELETE cascade
);
