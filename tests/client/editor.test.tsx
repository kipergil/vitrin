import { changedFields } from '@/pages/ProjectEditor';

const saved = {
  title: 'Board', summary: 'Keep', description: null, kind: 'app' as const, status: 'published' as const, projectUrl: null, repoUrl: 'https://github.com/a/b',
  embedUrl: null, embedEnabled: false, embedHeight: 600, coverImage: null, featured: false, listed: true, feedbackEnabled: true, sortOrder: 0, categoryIds: ['c1'],
};

describe('project editor sends only what changed', () => {
  it('an untouched form sends nothing', () => {
    expect(changedFields(saved, { ...saved })).toEqual({});
  });
  it('renaming sends the title alone — status and summary stay absent, not null', () => {
    expect(changedFields(saved, { ...saved, title: 'Board 2' })).toEqual({ title: 'Board 2' });
  });
  it('clearing a text field sends an explicit null', () => {
    expect(changedFields(saved, { ...saved, summary: '   ' })).toEqual({ summary: null });
  });
  it('an empty field that was already null is not a change', () => {
    expect(changedFields(saved, { ...saved, description: '' })).toEqual({});
  });
  it('category changes are detected by value', () => {
    expect(changedFields(saved, { ...saved, categoryIds: ['c1'] })).toEqual({});
    expect(changedFields(saved, { ...saved, categoryIds: ['c1', 'c2'] })).toEqual({ categoryIds: ['c1', 'c2'] });
  });
});
