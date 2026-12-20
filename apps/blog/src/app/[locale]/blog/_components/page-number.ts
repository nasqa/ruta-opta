import { notFound } from 'next/navigation';

// /pagina/{n}: a plain positive integer, no leading zero, no sign, no exponent. "02" is not page 2: it would be a second address for it. Four
// digits is far beyond any listing and keeps the offset a sane number
export const parsePage = (segment: string) => {
  if (!/^[1-9]\d{0,3}$/.test(segment)) notFound();
  return Number(segment);
};

// What generateStaticParams returns when no listing has a second page yet: a complete param set is required (ensureStatic), and this one
// is not a page number, so the route answers it with a 404
export const placeholderPage = '__placeholder__';
