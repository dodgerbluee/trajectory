/**
 * Audit event persistence: write field-level change records to audit_events.
 */

import { pool, query, type Queryable } from '../../../db/connection.js';
import type { ParsedQs } from 'qs';
import type { AuditChanges } from './field-diff.js';
import { auditChangesSummary } from './field-diff.js';
import { createPaginatedResponse, parsePaginationParams, type ApiResponse, type AuditHistoryEvent } from '../../../types/api.js';

export type AuditEntityType = 'visit' | 'illness' | 'person';

export type AuditAction = 'created' | 'updated' | 'deleted' | 'moved';

export interface RecordAuditEventParams {
  entityType: AuditEntityType;
  entityId: number;
  userId: number | null;
  action: AuditAction;
  changes: AuditChanges;
  summary?: string | null;
}

/**
 * Persist one audit event to audit_events.
 * Call after a successful create/update/delete when changes is non-empty (or always for created/deleted).
 */
export async function recordAuditEvent(params: RecordAuditEventParams, db: Queryable = pool): Promise<void> {
  const { entityType, entityId, userId, action, changes } = params;
  const summary = params.summary ?? auditChangesSummary(changes, entityType);

  // Limit individual change value size to prevent excessive storage
  const sanitizedChanges = sanitizeChanges(changes);

  await db.query(
    `INSERT INTO audit_events (entity_type, entity_id, user_id, action, changes, summary)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [
      entityType,
      entityId,
      userId,
      action,
      JSON.stringify(sanitizedChanges),
      summary,
    ]
  );
}

/**
 * Sanitize changes to prevent excessive storage (truncate very long values).
 */
function sanitizeChanges(changes: AuditChanges): AuditChanges {
  const MAX_VALUE_LENGTH = 1000; // Truncate very long values
  const sanitized: AuditChanges = {};
  for (const [key, { before, after }] of Object.entries(changes)) {
    sanitized[key] = {
      before: truncateValue(before, MAX_VALUE_LENGTH),
      after: truncateValue(after, MAX_VALUE_LENGTH),
    };
  }
  return sanitized;
}

/**
 * Truncate string values that exceed maxLength.
 */
function truncateValue(value: unknown, maxLength: number): unknown {
  if (typeof value === 'string' && value.length > maxLength) {
    return value.substring(0, maxLength) + '...';
  }
  return value;
}

interface AuditRow {
  id: string;
  entity_id: number;
  user_id: number | null;
  user_name: string | null;
  user_email: string | null;
  action: AuditAction;
  changed_at: Date;
  changes: AuditChanges | null;
  summary: string | null;
}

/** One page of a record's change history, newest first. The caller checks access to the record. */
export async function getAuditHistory(
  entityType: AuditEntityType,
  entityId: number,
  params: ParsedQs
): Promise<ApiResponse<AuditHistoryEvent[]>> {
  const pagination = parsePaginationParams(params);
  const count = await query<{ total: number }>(
    'SELECT COUNT(*)::int AS total FROM audit_events WHERE entity_type = $1 AND entity_id = $2',
    [entityType, entityId]
  );
  const result = await query<AuditRow>(
    `SELECT ae.id, ae.entity_id, ae.user_id, ae.action, ae.changed_at, ae.changes, ae.summary,
            u.username AS user_name, u.email AS user_email
     FROM audit_events ae
     LEFT JOIN users u ON u.id = ae.user_id
     WHERE ae.entity_type = $1 AND ae.entity_id = $2
     ORDER BY ae.changed_at DESC, ae.id DESC
     LIMIT $3 OFFSET $4`,
    [entityType, entityId, pagination.limit, pagination.offset]
  );
  const events = result.rows.map((row) => {
    const changes = row.changes ?? {};
    return {
      ...row,
      id: Number(row.id),
      entity_type: entityType,
      changed_at: row.changed_at.toISOString(),
      changes,
      // Built from the changes when there are any, which leaves out ones that only look like changes.
      summary: auditChangesSummary(changes, entityType) || row.summary,
    };
  });
  return createPaginatedResponse(events, count.rows[0].total, pagination);
}

/** Remove a deleted record's history, which holds copies of its contents. */
export async function deleteAuditHistory(db: Queryable, entityType: AuditEntityType, entityIds: number[]): Promise<void> {
  await db.query('DELETE FROM audit_events WHERE entity_type = $1 AND entity_id = ANY($2::int[])', [entityType, entityIds]);
}
