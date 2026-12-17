/**
 * The automatic-screenshot job. A project's screenshot lives in its own field
 * (auto_screenshot), never in the member's cover or gallery, and is shown only
 * when the member has not chosen a cover.
 *
 * States: null (never looked at) → pending → ready | failed | skipped.
 * A failed capture is retried once it is a day old; ready and skipped are final
 * until the project's link changes or the member asks for a new one.
 */
import type { ProjectStatusSummary } from '../../shared/types';
import { ScreenshotError, type ScreenshotProvider } from '../lib/screenshot';
import type { ProjectRow, Storage, UserRow } from '../storage';
import { badRequest } from './errors';
import { loadOwnedProject } from './projects';

export const SCREENSHOT_FIELDS = ['vitrin_projects.auto_screenshot', 'vitrin_projects.screenshot_status', 'vitrin_projects.screenshot_at'];
export const RETRY_FAILED_AFTER_MS = 24 * 60 * 60 * 1000;

export interface JobOptions {
  owner?: string;
  /** Most captures in one run. */
  limit: number;
  /** Stop starting new captures after this long; a capture already started finishes. */
  budgetMs: number;
  now?: () => number;
}

export interface JobResult {
  ran: boolean;
  reason?: string;
  results: ProjectStatusSummary[];
}

/** Captures one project and records the outcome. Never throws for a capture failure. */
export async function captureScreenshot(storage: Storage, provider: ScreenshotProvider, row: ProjectRow, now = Date.now): Promise<ProjectStatusSummary> {
  const at = new Date(now()).toISOString();
  if (!row.project_url) {
    await storage.updateProject(row.id, { screenshot_status: 'skipped', screenshot_at: at });
    return { id: row.id, status: 'skipped' };
  }
  let fileId: string;
  try {
    const shot = await provider(row.project_url);
    fileId = await storage.uploadSystemImage(shot.bytes, `vitrin-auto-${row.id}.${shot.kind.extension}`, shot.kind.mime);
  } catch (error) {
    // Rate-limited: the project stays queued and the next kick or sweep takes it.
    if (error instanceof ScreenshotError && error.busy) {
      await storage.updateProject(row.id, { screenshot_status: 'pending' });
      return { id: row.id, status: 'pending', error: error.message };
    }
    const message = error instanceof ScreenshotError ? error.message : 'Unexpected error';
    if (!(error instanceof ScreenshotError)) console.error('[screenshots] capture failed', row.id, error);
    await storage.updateProject(row.id, { screenshot_status: 'failed', screenshot_at: at });
    return { id: row.id, status: 'failed', error: message };
  }
  await storage.updateProject(row.id, { auto_screenshot: fileId, screenshot_status: 'ready', screenshot_at: at });
  if (row.auto_screenshot && row.auto_screenshot !== fileId) await storage.deleteFileQuietly(row.auto_screenshot);
  return { id: row.id, status: 'ready' };
}

/** One sweep over the projects that are due. Safe to run concurrently with itself only in the sense that the worst case is one duplicate capture. */
export async function runScreenshotJob(storage: Storage, provider: ScreenshotProvider | null, opts: JobOptions): Promise<JobResult> {
  if (!provider) return { ran: false, reason: 'No screenshot provider is configured', results: [] };
  const pending = await storage.pendingFields();
  if (SCREENSHOT_FIELDS.some((f) => pending.includes(f))) {
    return { ran: false, reason: 'The screenshot fields are not in the schema yet; run directus:schema:apply', results: [] };
  }
  const now = opts.now ?? Date.now;
  const started = now();
  const due = await storage.listProjectsNeedingScreenshot({
    owner: opts.owner,
    retryFailedBefore: new Date(started - RETRY_FAILED_AFTER_MS).toISOString(),
    limit: opts.limit,
  });
  const results: ProjectStatusSummary[] = [];
  for (const row of due) {
    if (now() - started > opts.budgetMs) break;
    const result = await captureScreenshot(storage, provider, row, now);
    results.push(result);
    if (result.status === 'pending') break; // the service is busy: stop asking for now
  }
  return { ran: true, results };
}

/** The member asked for a fresh screenshot of one project: queue it. The caller runs the capture in the background. */
export async function queueScreenshot(storage: Storage, user: UserRow, projectId: string): Promise<ProjectRow> {
  const row = await loadOwnedProject(storage, user, projectId);
  if (!row.project_url) throw badRequest('Add the project link first: the screenshot is taken of that page.');
  return storage.updateProject(row.id, { screenshot_status: 'pending' });
}
