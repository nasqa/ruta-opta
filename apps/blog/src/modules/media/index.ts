// Client-safe entry: the upload of a photo and the shapes it returns. The upload actions are in actions.ts (the hook calls them itself)
export { acceptAttribute, acceptedTypes, maxUploadBytes } from './constants';
export type { UploadedImage } from './dto';
export { usePhotoUpload } from './use-photo-upload';
export type { PhotoOutcome } from './use-photo-upload';
