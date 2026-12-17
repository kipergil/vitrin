import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Category, DirectoryMaker, DirectoryPage, DirectoryProject, EmbedCheck, ImportResult, UrlPreview, Feedback, Me, Profile, Project, ProjectDetail, PublicPortfolio, PublicProject, Screenshot, SocialLink,
} from '@shared/types';
import type { FeedbackStatus } from '@shared/enums';
import { api } from './queryClient';
import { useSession } from '@/lib/auth';

/** All server state goes through TanStack Query. Keys are listed once, here. */
export const keys = {
  me: ['me'] as const,
  projects: ['projects'] as const,
  project: (id: string) => ['projects', id] as const,
  categories: ['categories'] as const,
  links: ['links'] as const,
  feedback: ['feedback'] as const,
  portfolio: (username: string) => ['public', username] as const,
  publicProject: (username: string, slug: string) => ['public', username, slug] as const,
};

export function useMe() {
  const { isSignedIn } = useSession();
  return useQuery({ queryKey: keys.me, queryFn: () => api<Me>('/me'), enabled: isSignedIn });
}
/**
 * While a screenshot is queued the list re-reads itself every few seconds, so the
 * image appears without a reload. Capped, so a capture that never lands does not poll forever.
 */
const whileCapturing = (data: Project[] | Project | undefined, fetches: number) =>
  fetches < 60 && [data ?? []].flat().some((p) => p.screenshotStatus === 'pending') ? 5000 : false;

export const useProjects = () =>
  useQuery({
    queryKey: keys.projects,
    queryFn: () => api<Project[]>('/projects'),
    refetchInterval: (q) => whileCapturing(q.state.data, q.state.dataUpdateCount),
  });
export const useProject = (id: string) =>
  useQuery({
    queryKey: keys.project(id),
    queryFn: () => api<ProjectDetail>(`/projects/${id}`),
    refetchInterval: (q) => whileCapturing(q.state.data, q.state.dataUpdateCount),
  });
export const useCategories = () => useQuery({ queryKey: keys.categories, queryFn: () => api<Category[]>('/categories') });
export const useProfileLinks = () => useQuery({ queryKey: keys.links, queryFn: () => api<SocialLink[]>('/links') });
export const useFeedback = () => useQuery({ queryKey: keys.feedback, queryFn: () => api<Feedback[]>('/feedback') });
export const usePortfolio = (username: string) =>
  useQuery({ queryKey: keys.portfolio(username), queryFn: () => api<PublicPortfolio>(`/public/u/${encodeURIComponent(username)}`), retry: false });
export const usePublicProject = (username: string, slug: string) =>
  useQuery({
    queryKey: keys.publicProject(username, slug),
    queryFn: () => api<PublicProject>(`/public/u/${encodeURIComponent(username)}/${encodeURIComponent(slug)}`),
    retry: false,
  });

export type DirectoryTab = 'projects' | 'makers';
export interface DirectoryParams {
  q?: string;
  kind?: string;
  sort: string;
}

/** The public directory, a page at a time ("Load more"). Earlier results stay on screen while a new search loads. */
export function useDirectory<T extends DirectoryTab>(tab: T, params: DirectoryParams) {
  type Item = T extends 'projects' ? DirectoryProject : DirectoryMaker;
  return useInfiniteQuery({
    queryKey: ['directory', tab, params],
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({ sort: params.sort, page: String(pageParam) });
      if (params.q) qs.set('q', params.q);
      if (params.kind && tab === 'projects') qs.set('kind', params.kind);
      return api<DirectoryPage<Item>>(`/directory/${tab}?${qs}`);
    },
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.hasMore ? all.length + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

function useInvalidating<TVars, TData>(fn: (vars: TVars) => Promise<TData>, invalidate: readonly (readonly unknown[])[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(invalidate.map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}

export const useCreateProject = () =>
  useInvalidating((body: Record<string, unknown>) => api<ProjectDetail>('/projects', { method: 'POST', body }), [keys.projects, keys.me]);
export const useUpdateProject = (id: string) =>
  useInvalidating((body: Record<string, unknown>) => api<ProjectDetail>(`/projects/${id}`, { method: 'PATCH', body }), [keys.projects, keys.me]);
/** Saves the member's project order. The list moves at once; a refused save puts it back. */
export function useReorderProjects() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api<Project[]>('/projects/order', { method: 'PUT', body: { ids } }),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: keys.projects, exact: true });
      const before = qc.getQueryData<Project[]>(keys.projects);
      if (before) {
        const byId = new Map(before.map((p) => [p.id, p]));
        qc.setQueryData(keys.projects, ids.map((id, i) => ({ ...byId.get(id)!, sortOrder: i })));
      }
      return { before };
    },
    onError: (_error, _ids, context) => {
      if (context?.before) qc.setQueryData(keys.projects, context.before);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.projects, exact: true }),
  });
}
export const useImportLinks = () =>
  useInvalidating((text: string) => api<ImportResult>('/projects/import', { method: 'POST', body: { text } }), [keys.projects, keys.me]);
export const useRetakeScreenshot = (id: string) =>
  useInvalidating((_: void) => api<ProjectDetail>(`/projects/${id}/auto-screenshot`, { method: 'POST' }), [keys.projects]);
export const useDeleteProject = () =>
  useInvalidating((id: string) => api<void>(`/projects/${id}`, { method: 'DELETE' }), [keys.projects, keys.me, keys.feedback]);

export const useAddScreenshot = (projectId: string) =>
  useInvalidating((file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api<Screenshot>(`/projects/${projectId}/screenshots`, { method: 'POST', form });
  }, [keys.project(projectId)]);
export const useDeleteScreenshot = (projectId: string) =>
  useInvalidating((id: string) => api<void>(`/screenshots/${id}`, { method: 'DELETE' }), [keys.project(projectId)]);

export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  return (await api<{ fileId: string }>('/uploads', { method: 'POST', form })).fileId;
}

export const useCreateCategory = () =>
  useInvalidating((name: string) => api<Category>('/categories', { method: 'POST', body: { name } }), [keys.categories, keys.me]);
export const useRenameCategory = () =>
  useInvalidating((v: { id: string; name: string }) => api<Category>(`/categories/${v.id}`, { method: 'PATCH', body: { name: v.name } }), [keys.categories]);
export const useDeleteCategory = () =>
  useInvalidating((id: string) => api<void>(`/categories/${id}`, { method: 'DELETE' }), [keys.categories, keys.projects, keys.me]);

export const useCreateLink = (projectId: string | null) =>
  useInvalidating(
    (v: { platform: string; url: string }) => api<SocialLink>('/links', { method: 'POST', body: { ...v, projectId } }),
    projectId ? [keys.project(projectId)] : [keys.links],
  );
export const useDeleteLink = (projectId: string | null) =>
  useInvalidating((id: string) => api<void>(`/links/${id}`, { method: 'DELETE' }), projectId ? [keys.project(projectId)] : [keys.links]);

export const useUpdateProfile = () =>
  useInvalidating((body: Record<string, unknown>) => api<Profile>('/me/profile', { method: 'PATCH', body }), [keys.me]);

export const useSetFeedbackStatus = () =>
  useInvalidating((v: { id: string; status: FeedbackStatus }) => api<Feedback>(`/feedback/${v.id}`, { method: 'PATCH', body: { status: v.status } }), [keys.feedback]);
export const useDeleteFeedback = () =>
  useInvalidating((id: string) => api<void>(`/feedback/${id}`, { method: 'DELETE' }), [keys.feedback, keys.me]);

export const useSendFeedback = (projectId: string) =>
  useMutation({ mutationFn: (body: Record<string, unknown>) => api<{ ok: true }>(`/public/projects/${projectId}/feedback`, { method: 'POST', body }) });
export const useUrlPreview = () =>
  useMutation({ mutationFn: (url: string) => api<UrlPreview>('/url-preview', { method: 'POST', body: { url } }) });
export const useEmbedCheck = () =>
  useMutation({ mutationFn: (url: string) => api<EmbedCheck>('/embed-check', { method: 'POST', body: { url } }) });
export const useBillingRedirect = (kind: 'checkout' | 'portal') =>
  useMutation({
    mutationFn: () => api<{ url: string }>(`/billing/${kind}`, { method: 'POST' }),
    onSuccess: ({ url }) => window.location.assign(url),
  });
