// Client-safe entry: the image dialog and the shapes it returns. The upload actions are in actions.ts (the dialog calls them itself)
export { acceptedTypes, maxUploadBytes } from './constants';
export type { UploadedImage } from './dto';
export { ImageDialog } from './image-dialog';
export type { ImageDialogProps } from './image-dialog';
