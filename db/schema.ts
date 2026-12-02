import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

// The server owns the JSON document. It includes the two player sessions,
// authoritative shared progress and command acknowledgements. Every mutation
// uses revision compare-and-swap; expiry is a Unix timestamp in milliseconds.
export const coopRooms = sqliteTable('coop_rooms', {
  id: text('id').primaryKey(),
  revision: integer('revision').notNull(),
  state: text('state').notNull(),
  expiresAt: integer('expires_at').notNull(),
});
