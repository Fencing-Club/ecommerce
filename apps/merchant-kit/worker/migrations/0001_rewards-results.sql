CREATE TABLE `order_rewards` (
	`shop` text NOT NULL,
	`order_id` text NOT NULL,
	`reward` text NOT NULL,
	`tier_minimum` real,
	`cost` real,
	`unknown_cost` text,
	PRIMARY KEY(`shop`, `order_id`, `reward`),
	FOREIGN KEY (`shop`,`order_id`) REFERENCES `reward_orders`(`shop`,`order_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `reward_orders` (
	`shop` text NOT NULL,
	`order_id` text NOT NULL,
	`ordered_at` integer NOT NULL,
	`sales` real NOT NULL,
	PRIMARY KEY(`shop`, `order_id`)
);
--> statement-breakpoint
CREATE INDEX `reward_orders_shop_ordered` ON `reward_orders` (`shop`,`ordered_at`);