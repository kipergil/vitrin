import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ProjectSort } from '@shared/enums';
import { filterProjects, sortProjects } from '@shared/logic';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/Field';
import { ShareButton } from '@/components/ShareButton';
import { Avatar, MissingPage, PortfolioSkeleton, ProjectCard, PublicFrame, SocialLinks } from '@/components/PublicBits';
import { usePortfolio } from '@/lib/hooks';
import { cn } from '@/lib/utils';

export default function PublicPortfolio({ username }: { username: string }) {
  const { data, isLoading, isError } = usePortfolio(username);
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [sort, setSort] = useState<ProjectSort>('custom');

  const visible = useMemo(
    () => (data ? sortProjects(filterProjects(data.projects, { query, categoryId }), sort) : []),
    [data, query, categoryId, sort],
  );

  if (isLoading) {
    return (
      <PublicFrame accent="ink" showBranding={false}>
        <PortfolioSkeleton />
      </PublicFrame>
    );
  }
  if (isError || !data) return <MissingPage title="Nothing in this window" body={`There is no public page at /u/${username}.`} />;

  const { profile, projects, categories, links } = data;
  return (
    <PublicFrame accent={profile.accent} showBranding={data.showBranding} seed={profile.username}>
      <header className="flex flex-col items-center gap-4 pb-8 pt-4 text-center">
        <Avatar profile={profile} />
        <div>
          <h1 className="text-4xl font-semibold sm:text-5xl">{profile.displayName}</h1>
          {profile.headline && <p className="mt-2 text-lg text-muted-foreground">{profile.headline}</p>}
        </div>
        {profile.bio && <p className="max-w-prose whitespace-pre-line text-muted-foreground">{profile.bio}</p>}
        <SocialLinks links={links} className="justify-center" />
        <ShareButton
          subject={{ kind: 'profile', title: profile.displayName, description: profile.headline ?? profile.bio, url: `${window.location.origin}/u/${profile.username}` }}
        />
      </header>

      {projects.length === 0 ? (
        <p className="border-t py-16 text-center text-muted-foreground">{profile.displayName} has not published anything yet.</p>
      ) : (
        <>
          <div className="sticky top-0 z-sticky -mx-5 mb-8 border-y bg-background/90 px-5 py-2.5 backdrop-blur">
            <div className="mx-auto flex max-w-2xl items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  type="search"
                  aria-label="Search projects"
                  placeholder={`Search ${projects.length} projects`}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="h-9 pl-9 text-base sm:text-sm"
                />
              </div>
              <div className="w-32 shrink-0 sm:w-40">
                <NativeSelect aria-label="Sort projects" value={sort} onChange={(e) => setSort(e.target.value as ProjectSort)} className="h-9 text-sm">
                  {ProjectSort.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            {categories.length > 0 && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:justify-center sm:overflow-visible" role="group" aria-label="Filter by category">
                {[{ id: null as string | null, name: 'All' }, ...categories].map((c) => (
                  <button
                    key={c.id ?? 'all'}
                    type="button"
                    aria-pressed={categoryId === c.id}
                    onClick={() => setCategoryId(c.id)}
                    className={cn(
                      'pressable whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs',
                      categoryId === c.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="sr-only" role="status">
            {visible.length} of {projects.length} projects shown
          </p>
          {visible.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-muted-foreground">No projects match that search.</p>
              <button
                type="button"
                className="mt-2 font-medium underline underline-offset-4 hover:text-primary"
                onClick={() => {
                  setQuery('');
                  setCategoryId(null);
                }}
              >
                Clear filters
              </button>
            </div>
          ) : profile.layout === 'list' ? (
            <div className="border-t">
              {visible.map((p) => (
                <ProjectCard key={p.id} project={p} categories={categories} username={profile.username} layout="list" />
              ))}
            </div>
          ) : (
            <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((p) => (
                <ProjectCard key={p.id} project={p} categories={categories} username={profile.username} layout="grid" />
              ))}
            </div>
          )}
        </>
      )}
    </PublicFrame>
  );
}
