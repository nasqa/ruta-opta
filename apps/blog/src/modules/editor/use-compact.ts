'use client';

import { useMediaQuery } from '@mantine/hooks';

// A phone, where the text has its toolbar over the keyboard and everything else comes up from the bottom as a labelled sheet. The same width as the stylesheets' query
export const useCompact = () => useMediaQuery('(max-width: 48em)');
