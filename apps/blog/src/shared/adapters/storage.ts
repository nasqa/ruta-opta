import 'server-only';
import { env } from '../env';
import type { StoragePort } from './ports';
import { selectStorage } from './storage-select';

let cached: ReturnType<typeof selectStorage> | undefined;
const selected = () => (cached ??= selectStorage(env()));

// Chosen by STORAGE_ADAPTER; the production build refuses the stand-in
export const storage = (): StoragePort => selected().port;
// The stand-in's own HTTP faces (an upload URL and a public read route); null for any other adapter, and their routes then answer 404
export const standInStorage = () => selected().standIn;
