import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

// The address as the browser has it, with its values: usePathname below answers with the template of the route
export { usePathname as useAddress } from 'next/navigation';

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
