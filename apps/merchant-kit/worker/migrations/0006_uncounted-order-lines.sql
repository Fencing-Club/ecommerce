CREATE TABLE `uncounted_order_lines` (
	`shop` text NOT NULL,
	`order_id` text NOT NULL,
	`line_id` text NOT NULL,
	PRIMARY KEY(`shop`, `order_id`, `line_id`),
	FOREIGN KEY (`shop`,`order_id`) REFERENCES `reward_orders`(`shop`,`order_id`) ON UPDATE no action ON DELETE cascade
);
