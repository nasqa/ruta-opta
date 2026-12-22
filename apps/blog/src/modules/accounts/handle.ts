import { isHandle, slugify } from '@/shared/slug';

const maxLength = 30;

// The @ a name gives, client-safe so the form can show it while the name is typed: "Ana María Ruiz" is @ana-maria-ruiz. A name too short, or one that is a
// word of the site, takes a suffix; a taken one takes the next number
export const deriveHandle = (name: string, taken: ReadonlySet<string> = new Set()) => {
  const base = slugify(name, maxLength) || 'autor';
  const withSuffix = (suffix: string) => `${base.slice(0, maxLength - suffix.length).replace(/-+$/, '')}${suffix}`;
  const free = (handle: string) => isHandle(handle) && !taken.has(handle);

  return [base, ...Array.from({ length: 98 }, (_, index) => withSuffix(`-${index + 2}`))].find(free) ?? withSuffix(`-${Date.now().toString(36)}`);
};
