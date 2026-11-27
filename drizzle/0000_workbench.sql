CREATE TABLE `records` (
  `owner` text NOT NULL,
  `id` text NOT NULL,
  `kind` text NOT NULL,
  `revision` integer NOT NULL,
  `updated_at` text NOT NULL,
  `last_change` text NOT NULL,
  `body` text NOT NULL,
  PRIMARY KEY (`owner`, `id`)
);
--> statement-breakpoint
CREATE TABLE `events` (
  `owner` text NOT NULL,
  `record_id` text NOT NULL,
  `revision` integer NOT NULL,
  `occurred_at` text NOT NULL,
  `details` text NOT NULL,
  PRIMARY KEY (`owner`, `record_id`, `revision`)
);
--> statement-breakpoint
CREATE TABLE `initialized` (`owner` text PRIMARY KEY NOT NULL);
