import { cacheLife } from 'next/cache';

// The clock is read inside a cache: Cache Components refuses a bare new Date() in a page that prerenders. The year in the footer then changes
// when the cached value expires, within days of New Year, which is as exact as a copyright line needs
export const currentYear = async () => {
  'use cache';
  cacheLife('days');

  return new Date().getFullYear();
};
