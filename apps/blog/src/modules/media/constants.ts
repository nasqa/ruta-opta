// Client-safe: the limits the browser checks before it uploads and the server checks again after
export const maxUploadBytes = 12 * 1024 * 1024;
export const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
// iOS converts a HEIC photo to JPEG for a file input only when the list does not name HEIC
export const acceptAttribute = acceptedTypes.join(',');
export const maxAltLength = 300;
export const minAltLength = 3;
export const maxAuthorizationRefLength = 200;
export const peoplePresences = ['none', 'authorized'] as const;
