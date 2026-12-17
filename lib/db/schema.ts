import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type SQLiteColumn,
} from 'drizzle-orm/sqlite-core';

/**
 * Modelo de datos (docs/02-arquitectura.md §3).
 *
 * Fechas: se guardan como epoch en milisegundos (`mode: 'timestamp_ms'`) y se
 * exponen como `Date`. Es lo que permite ordenar y filtrar "próximos eventos",
 * cosa que los strings libres del modelo anterior no permitían.
 */

export const USER_ROLES = ['attendee', 'organizer', 'admin'] as const;
export const BOOKING_STATUSES = ['confirmed', 'cancelled'] as const;
export const ROLE_REQUEST_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const REQUESTABLE_ROLES = ['organizer'] as const;

const now = () => new Date();

/**
 * CHECK real en el DDL. El `enum` de Drizzle solo restringe en TypeScript: sin
 * esto, un cliente que no pasa por los tipos (`role='hacker'`) entra igual.
 * El nombre del constraint tiene que coincidir con el DDL de 02-arquitectura §3.
 */
function enumCheck(name: string, column: SQLiteColumn, values: readonly string[]) {
  // DDL, no query: los valores tienen que ir literales. `sql` con un string
  // interpola un placeholder (`in (?, ?)`) y SQLite rechaza eso en un CREATE TABLE.
  const list = sql.raw(values.map(quoteLiteral).join(', '));
  return check(name, sql`${column} in (${list})`);
}

/** `'attendee'` con las comillas simples escapadas, como exige SQLite. */
function quoteLiteral(value: string): string {
  return "'" + value.split("'").join("''") + "'";
}

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    role: text('role', { enum: USER_ROLES }).notNull().default('attendee'),
    emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
    image: text('image'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`0`)
      .$defaultFn(now),
  },
  (table) => [enumCheck('users_role_check', table.role, USER_ROLES)],
);

/**
 * Tablas de better-auth (F1, ADR-007). Los campos siguen el modelo que espera el
 * adaptador Drizzle (`user`, `session`, `account`, `verification`).
 */
export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  token: text('token').notNull().unique(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
});

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
});

export const verifications = sqliteTable('verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
});

export const events = sqliteTable(
  'events',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    overview: text('overview').notNull(),
    imageUrl: text('image_url').notNull(),
    venue: text('venue').notNull(),
    location: text('location').notNull(),
    startsAt: integer('starts_at', { mode: 'timestamp_ms' }).notNull(),
    endsAt: integer('ends_at', { mode: 'timestamp_ms' }),
    mode: text('mode').notNull(),
    audience: text('audience').notNull(),
    capacity: integer('capacity'),
    organizerId: text('organizer_id')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
  },
  (table) => [
    index('events_starts_at_idx').on(table.startsAt),
    index('events_organizer_idx').on(table.organizerId),
  ],
);

export const eventTags = sqliteTable(
  'event_tags',
  {
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
  },
  (table) => [primaryKey({ columns: [table.eventId, table.tag] })],
);

export const eventAgenda = sqliteTable(
  'event_agenda',
  {
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    item: text('item').notNull(),
  },
  (table) => [primaryKey({ columns: [table.eventId, table.position] })],
);

export const bookings = sqliteTable(
  'bookings',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    attendeeEmail: text('attendee_email').notNull(),
    // Nullable para poder agregar la columna con ALTER TABLE en SQLite; la app
    // siempre la setea con el usuario de la sesión (F3).
    userId: text('user_id').references(() => users.id),
    status: text('status', { enum: BOOKING_STATUSES }).notNull().default('confirmed'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
  },
  (table) => [
    // Un email reserva una sola vez el mismo evento; lo decide la base, no la UI.
    uniqueIndex('bookings_event_email_unique').on(table.eventId, table.attendeeEmail),
    index('bookings_user_idx').on(table.userId),
    enumCheck('bookings_status_check', table.status, BOOKING_STATUSES),
  ],
);

export const roleRequests = sqliteTable(
  'role_requests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    requestedRole: text('requested_role', { enum: REQUESTABLE_ROLES }).notNull(),
    status: text('status', { enum: ROLE_REQUEST_STATUSES }).notNull().default('pending'),
    reviewedBy: text('reviewed_by').references(() => users.id),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
  },
  (table) => [
    index('role_requests_user_idx').on(table.userId),
    enumCheck('role_requests_status_check', table.status, ROLE_REQUEST_STATUSES),
    enumCheck('role_requests_role_check', table.requestedRole, REQUESTABLE_ROLES),
  ],
);

export const auditLog = sqliteTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    actorId: text('actor_id')
      .notNull()
      .references(() => users.id),
    targetUserId: text('target_user_id')
      .notNull()
      .references(() => users.id),
    action: text('action').notNull(),
    details: text('details'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
  },
  (table) => [
    index('audit_log_created_idx').on(table.createdAt),
    index('audit_log_target_idx').on(table.targetUserId),
  ],
);

export const checkIns = sqliteTable('check_ins', {
  id: text('id').primaryKey(),
  // El unique hace que escanear dos veces el mismo QR sea idempotente.
  bookingId: text('booking_id')
    .notNull()
    .unique()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  checkedInAt: integer('checked_in_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(now),
  checkedInBy: text('checked_in_by')
    .notNull()
    .references(() => users.id),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type Verification = typeof verifications.$inferSelect;
export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;
export type EventTag = typeof eventTags.$inferSelect;
export type EventAgendaItem = typeof eventAgenda.$inferSelect;
export type RoleRequest = typeof roleRequests.$inferSelect;
export type AuditLogEntry = typeof auditLog.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;
export type CheckIn = typeof checkIns.$inferSelect;
