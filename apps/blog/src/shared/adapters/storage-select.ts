import { createR2Storage } from './storage-r2';
import { createStandInStorage, type StandInStorage } from './storage-stand-in';
import type { StoragePort } from './ports';

// The two adapters, chosen by STORAGE_ADAPTER. Pure (the environment comes in as a value), so the choice and the gate on the stand-in's two
// routes are tested without a server: those routes answer 404 whenever `standIn` is null
type Selection = {
  // env() types an adapter as string; anything but the two known values is refused below
  STORAGE_ADAPTER: string;
  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET?: string;
  R2_PRIVATE_BUCKET?: string;
  MEDIA_PUBLIC_BASE_URL?: string;
  STANDIN_DIR: string;
  BETTER_AUTH_SECRET: string;
};

export const selectStorage = (env: Selection): { port: StoragePort; standIn: StandInStorage | null } => {
  if (env.STORAGE_ADAPTER === 'stand-in') {
    const standIn = createStandInStorage({ dir: env.STANDIN_DIR, secret: env.BETTER_AUTH_SECRET });
    return { port: standIn, standIn };
  }
  if (env.STORAGE_ADAPTER !== 'r2') throw new Error('STORAGE_ADAPTER is r2 or stand-in');
  const { R2_ACCOUNT_ID: accountId, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey, R2_BUCKET: bucket, R2_PRIVATE_BUCKET: privateBucket, MEDIA_PUBLIC_BASE_URL: publicBaseUrl } = env;
  // env() refuses an r2 adapter without these, or with one bucket for both; this keeps a broken invariant from falling back to something else
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !privateBucket || !publicBaseUrl) throw new Error('STORAGE_ADAPTER=r2 needs the R2_* variables and MEDIA_PUBLIC_BASE_URL');
  if (bucket === privateBucket) throw new Error('STORAGE_ADAPTER=r2 needs R2_PRIVATE_BUCKET to be another bucket than R2_BUCKET');

  return { port: createR2Storage({ accountId, accessKeyId, secretAccessKey, bucket, privateBucket, publicBaseUrl }), standIn: null };
};
