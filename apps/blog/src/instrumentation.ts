import { env } from '@/shared/env';

// Runs once when a server instance starts, before it takes requests: a missing or malformed variable stops the boot with every problem listed
export const register = () => {
  env();
};
