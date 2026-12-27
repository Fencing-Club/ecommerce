ALTER TABLE `order_rewards` ADD `shipping_minimum` real;--> statement-breakpoint
ALTER TABLE `reward_orders` ADD `gift_subtotal` real;--> statement-breakpoint
ALTER TABLE `reward_orders` ADD `refunded` integer DEFAULT false NOT NULL;