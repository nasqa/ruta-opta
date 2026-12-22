'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { finishUpload, requestUpload } from './actions';
import type { UploadedImage } from './dto';
import { putFile } from './put-file';
import { uploadImage } from './upload-image';

export type PhotoOutcome = { status: 'ok'; image: UploadedImage } | { status: 'error'; message: string };

// The upload of one photo, with its failures already in words: the editor, which does not know this module, is handed the function
export const usePhotoUpload = (postId: string) => {
  const t = useTranslations('Media');

  return useCallback(
    async (file: File, onProgress: (percent: number) => void): Promise<PhotoOutcome> => {
      const outcome = await uploadImage({ requestUpload, finishUpload, put: putFile(onProgress) }, file, postId);

      return outcome.status === 'ok' ? outcome : { status: 'error', message: t(`errors.${outcome.error}`) };
    },
    [postId, t],
  );
};
