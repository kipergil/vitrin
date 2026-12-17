import type { FeedbackStatus } from '../../shared/enums';
import type { FeedbackCreate } from '../../shared/schemas';
import type { Feedback } from '../../shared/types';
import type { Storage, UserRow } from '../storage';
import { AppError, notFound } from './errors';
import { toFeedback } from './mappers';
import { canReceiveFeedback } from './quota';

/** Public write. Returns false when the message was dropped as spam (the caller still answers 201). */
export async function submitFeedback(storage: Storage, projectId: string, input: FeedbackCreate): Promise<boolean> {
  const project = await storage.getProject(projectId);
  if (!project || project.status !== 'published' || !project.feedback_enabled) throw notFound('This project is not taking feedback');
  const profile = await storage.getProfileByOwner(project.owner);
  if (!profile?.is_public) throw notFound('This project is not taking feedback');
  if (input.website) return false; // honeypot
  const owner = await storage.getUserById(project.owner);
  if (!owner || !(await canReceiveFeedback(storage, owner))) {
    throw new AppError(429, 'feedback_full', 'This project has received all the feedback it can take this month.');
  }
  await storage.createFeedback({
    owner: project.owner,
    project: project.id,
    author_name: input.authorName ?? null,
    author_email: input.authorEmail ?? null,
    rating: input.rating ?? null,
    message: input.message,
    status: 'new',
  });
  return true;
}

export async function listFeedback(storage: Storage, user: UserRow): Promise<Feedback[]> {
  const [rows, projects] = await Promise.all([storage.listFeedback(user.id), storage.listProjects(user.id)]);
  const titles = new Map(projects.map((p) => [p.id, p.title]));
  return rows.map((r) => toFeedback(r, titles.get(r.project) ?? null));
}

async function loadOwned(storage: Storage, user: UserRow, id: string) {
  const row = await storage.getFeedback(id);
  if (!row || row.owner !== user.id) throw notFound('Feedback not found');
  return row;
}

export async function setFeedbackStatus(storage: Storage, user: UserRow, id: string, status: FeedbackStatus): Promise<Feedback> {
  await loadOwned(storage, user, id);
  return toFeedback(await storage.updateFeedback(id, { status }), null);
}

export async function deleteFeedback(storage: Storage, user: UserRow, id: string): Promise<void> {
  await loadOwned(storage, user, id);
  await storage.deleteFeedback(id);
}
