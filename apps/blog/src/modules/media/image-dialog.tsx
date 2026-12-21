'use client';

import { Button, Checkbox, Drawer, Image, TextInput } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { finishUpload, requestUpload } from './actions';
import { acceptAttribute, maxAltLength, maxAuthorizationRefLength, maxUploadBytes, minAltLength } from './constants';
import type { UploadedImage } from './dto';
import styles from './image-dialog.module.css';
import { type UploadFailure, uploadImage } from './upload-image';

export type ImageDialogProps = {
  // The post the picture is for: it names the desk address the picture is shown at while the post is not published
  postId: string;
  opened: boolean;
  onClose: () => void;
  // The processed image; the editor puts it in the body
  onInserted: (image: UploadedImage) => void;
};

const put = (url: string, init: { method: 'PUT'; headers: Record<string, string>; body: Blob }) => fetch(url, init);

// Picks a file, asks for its alt text (required) and whether people appear in it, uploads it straight to storage and has the server process it.
// A bottom sheet like the sign-in one: on a phone it sits where the thumb is, and the file input is the system's own picker
export const ImageDialog = ({ postId, opened, onClose, onInserted }: ImageDialogProps) => {
  const t = useTranslations('Media');
  const input = useRef<HTMLInputElement>(null);
  // The preview's object URL is made where the file is chosen and released when it is replaced or the dialog goes
  const [picked, setPicked] = useState<{ file: File; preview: string } | null>(null);
  const [alt, setAlt] = useState('');
  const [people, setPeople] = useState(false);
  const [authorization, setAuthorization] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UploadFailure | null>(null);

  const preview = picked?.preview;
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  const file = picked?.file ?? null;

  const reset = () => {
    setPicked(null);
    setAlt('');
    setPeople(false);
    setAuthorization('');
    setError(null);
  };
  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    setPicked(chosen ? { file: chosen, preview: URL.createObjectURL(chosen) } : null);
    setError(null);
  };

  const altOk = alt.trim().length >= minAltLength;
  const authorizationOk = !people || authorization.trim().length >= 3;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || !altOk || !authorizationOk || busy) return;
    setBusy(true);
    setError(null);
    const outcome = await uploadImage({ requestUpload, finishUpload, put }, file, {
      postId,
      alt: alt.trim(),
      peoplePresence: people ? 'authorized' : 'none',
      authorizationRef: people ? authorization.trim() : undefined,
    });
    setBusy(false);
    if (outcome.status === 'error') return setError(outcome.error);
    onInserted(outcome.image);
    reset();
    onClose();
  };

  return (
    <Drawer opened={opened} onClose={close} position="bottom" title={t('title')} size="auto" radius="lg">
      <form className={styles.form} onSubmit={submit} noValidate>
        <input ref={input} className={styles.file} type="file" accept={acceptAttribute} onChange={choose} data-testid="image-file" aria-label={t('choose')} />
        <div className={styles.row}>
          <Button type="button" variant="default" onClick={() => input.current?.click()}>
            {file ? t('change') : t('choose')}
          </Button>
        </div>
        <p className="t-body-sm">{t('hint', { size: Math.round(maxUploadBytes / 1_048_576) })}</p>
        {preview && <Image className={styles.preview} src={preview} alt="" />}
        <TextInput
          label={t('alt.label')}
          description={t('alt.description')}
          value={alt}
          onChange={(event) => setAlt(event.currentTarget.value)}
          maxLength={maxAltLength}
          required
          withAsterisk
        />
        <Checkbox label={t('people.label')} description={t('people.description')} checked={people} onChange={(event) => setPeople(event.currentTarget.checked)} />
        {people && (
          <TextInput
            label={t('authorization.label')}
            description={t('authorization.description')}
            value={authorization}
            onChange={(event) => setAuthorization(event.currentTarget.value)}
            maxLength={maxAuthorizationRefLength}
            required
            withAsterisk
          />
        )}
        {error && (
          <p role="alert" className={`${styles.alert} t-body-md`}>
            {t(`errors.${error}`)}
          </p>
        )}
        <div className={styles.row}>
          <Button type="submit" loading={busy} disabled={!file || !altOk || !authorizationOk}>
            {t('submit')}
          </Button>
          <Button type="button" variant="default" onClick={close} disabled={busy}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Drawer>
  );
};
