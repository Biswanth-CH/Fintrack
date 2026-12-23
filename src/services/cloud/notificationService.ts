import { getSupabase } from '../../lib/supabaseClient';
import type { AppNotification } from '../../types/finance';
import { ensureOk } from './cloudErrors';
import { asRows, str, strOrNull, type Row } from './rows';

const ENTITY_TYPES = ['transaction', 'account', 'goal', 'budget', 'schedule'] as const;
type EntityType = (typeof ENTITY_TYPES)[number];

function toNotification(row: Row): AppNotification {
  const entityType = strOrNull(row, 'entity_type');
  return {
    id: str(row, 'id'),
    userId: str(row, 'user_id'),
    kind: str(row, 'kind'),
    title: str(row, 'title'),
    body: str(row, 'body'),
    entityType: entityType && (ENTITY_TYPES as readonly string[]).includes(entityType) ? (entityType as EntityType) : null,
    entityId: strOrNull(row, 'entity_id'),
    dedupeKey: str(row, 'dedupe_key'),
    readAt: strOrNull(row, 'read_at'),
    createdAt: str(row, 'created_at'),
  };
}

/** Newest first. Notifications are written by the server only (the client can read, mark read and delete). */
export async function listNotifications(limit = 50): Promise<AppNotification[]> {
  const data = ensureOk(
    await getSupabase().from('notifications').select('id, user_id, kind, title, body, entity_type, entity_id, dedupe_key, read_at, created_at').order('created_at', { ascending: false }).limit(limit),
    'Could not load notifications.',
  );
  return asRows(data).map(toNotification);
}

export async function markRead(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  ensureOk(await getSupabase().from('notifications').update({ read_at: new Date().toISOString() }).in('id', [...ids]).is('read_at', null), 'Could not update notifications.');
}

/** Everything up to and including the newest one that was on screen. What arrives later stays. */
export async function clearNotifications(until: string): Promise<void> {
  ensureOk(await getSupabase().from('notifications').delete().lte('created_at', until), 'Could not clear the notifications.');
}

export async function deleteNotification(id: string): Promise<void> {
  ensureOk(await getSupabase().from('notifications').delete().eq('id', id), 'Could not delete the notification.');
}
