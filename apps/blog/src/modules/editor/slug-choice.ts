import { reservedSlugs, slugPattern, slugify } from '@/shared/slug';

const maxBase = 60;

// The address a post gets at its first publish: its title, ASCII-folded; the next free "-2", "-3"... when taken; the post's own id as the last
// resort (a title of only symbols, a reserved word, or twenty namesakes). `taken` is every slug in posts and slug_history that starts with the base,
// read inside the publish transaction. Never called again once a post has a slug: an address does not move because the title was corrected
export const slugBase = (title: string) => slugify(title, maxBase) || 'entrada';

export const chooseSlug = (title: string, postId: string, taken: ReadonlySet<string>) => {
  const base = slugBase(title);
  const free = (candidate: string) => slugPattern.test(candidate) && !reservedSlugs.has(candidate) && !taken.has(candidate);
  const candidates = [base, ...Array.from({ length: 19 }, (_, index) => `${base}-${index + 2}`)];

  return candidates.find(free) ?? `${base.slice(0, 50).replace(/-+$/, '')}-${postId.replaceAll('-', '').slice(-8)}`;
};
