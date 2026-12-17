import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import type { Category } from '@shared/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader, UsageMeter } from '@/components/AppShell';
import { LockedHint } from '@/components/LockedHint';
import { useCategories, useCreateCategory, useDeleteCategory, useMe, useProjects, useRenameCategory } from '@/lib/hooks';
import { errorMessage } from '@/lib/queryClient';

function CategoryRow({ category, count }: { category: Category; count: number }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const rename = useRenameCategory();
  const remove = useDeleteCategory();
  const fail = (error: unknown) => toast.error(errorMessage(error));

  if (editing) {
    return (
      <li>
        <form
          className="flex items-center gap-2 py-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            rename.mutate({ id: category.id, name }, { onSuccess: () => setEditing(false), onError: fail });
          }}
        >
          <Input aria-label="Category name" autoFocus required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" size="icon" aria-label="Save name" disabled={rename.isPending}>
            <Check />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Cancel" onClick={() => (setName(category.name), setEditing(false))}>
            <X />
          </Button>
        </form>
      </li>
    );
  }
  return (
    <li className="flex items-center gap-3 py-3">
      <span className="min-w-0 flex-1 truncate font-medium">{category.name}</span>
      <span className="tabular text-sm text-muted-foreground">
        {count} project{count === 1 ? '' : 's'}
      </span>
      <Button variant="ghost" size="icon" aria-label={`Rename ${category.name}`} onClick={() => setEditing(true)}>
        <Pencil />
      </Button>
      <Button variant="ghost" size="icon" aria-label={`Delete ${category.name}`} disabled={remove.isPending} onClick={() => remove.mutate(category.id, { onError: fail })}>
        <Trash2 />
      </Button>
    </li>
  );
}

export default function Categories() {
  const me = useMe();
  const categories = useCategories();
  const projects = useProjects();
  const create = useCreateCategory();
  const [name, setName] = useState('');
  const max = me.data?.limits.maxCategories ?? 0;
  const full = Boolean(categories.data && me.data && categories.data.length >= max);
  const countFor = (id: string) => projects.data?.filter((p) => p.categoryIds.includes(id)).length ?? 0;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Categories"
        description="Your own shelves. Visitors use them to filter your page."
        action={me.data && categories.data && <UsageMeter label="Categories" used={categories.data.length} max={max} />}
      />
      <form
        className="mb-6 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(name, { onSuccess: () => setName(''), onError: (error) => toast.error(errorMessage(error)) });
        }}
      >
        <Input aria-label="New category name" placeholder="e.g. Dashboards" maxLength={40} required value={name} onChange={(e) => setName(e.target.value)} disabled={full} />
        <Button type="submit" disabled={full || create.isPending || !name.trim()}>
          <Plus /> Add
        </Button>
      </form>
      {full && (
        <div className="mb-6">
          <LockedHint>{`Your plan includes ${max} categories.`}</LockedHint>
        </div>
      )}
      {categories.isLoading ? (
        <ul className="divide-y border-y" aria-busy="true" aria-label="Loading categories">
          {Array.from({ length: 3 }, (_, i) => (
            <li key={i} className="flex items-center gap-3 py-3">
              <Skeleton className="h-5 flex-1" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-9 w-20" />
            </li>
          ))}
        </ul>
      ) : categories.data?.length ? (
        <ul className="divide-y border-y">
          {categories.data.map((c) => (
            <CategoryRow key={c.id} category={c} count={countFor(c.id)} />
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed px-6 py-12 text-center text-muted-foreground">No categories yet. Add one above, then assign it from a project.</p>
      )}
    </div>
  );
}
