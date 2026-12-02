CREATE TABLE `coop_rooms` (
	`id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`state` text NOT NULL,
	`expires_at` integer NOT NULL
);
