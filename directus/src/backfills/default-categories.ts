import { DEFAULT_CATEGORIES } from '../../../shared/defaults';
import type { DirectusApi } from '../lib/api';
import type { ApplyReport } from '../schema/apply';

/**
 * Gives the starter categories to members who joined before they existed.
 * Run explicitly, never as part of apply. Idempotent: a member who already
 * has any category is skipped, so running it twice changes nothing and a
 * member's own choices are never overwritten.
 */
export async function backfillDefaultCategories(api: DirectusApi): Promise<ApplyReport> {
  const report: ApplyReport = { changes: [], warnings: [] };
  const users = await api.get<{ id: string }[]>('/items/vitrin_users', { fields: 'id', limit: '-1' });
  for (const user of users) {
    const existing = await api.get<unknown[]>('/items/vitrin_categories', { fields: 'id', limit: '1', filter: { owner: { _eq: user.id } } });
    if (existing.length) continue;
    for (const category of DEFAULT_CATEGORIES) {
      await api.post('/items/vitrin_categories', { owner: user.id, ...category });
    }
    report.changes.push(`seed ${DEFAULT_CATEGORIES.length} categories for member ${user.id}`);
  }
  return report;
}
