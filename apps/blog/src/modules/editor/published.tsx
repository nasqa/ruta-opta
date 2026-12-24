'use client';

import { Button, CopyButton } from '@mantine/core';
import { IconCheck, IconCopy, IconShare } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import dialog from './dialog.module.css';
import { iconSize } from './sheet';

const never = () => () => undefined;
const canShare = () => typeof navigator.share === 'function';

// What comes after publishing: read it, or take it to where people are. Copying the address is always there; the system's share sheet, where the browser has one
export const Published = ({ address, title }: { address: string; title: string }) => {
  const t = useTranslations('Editor.publish');
  const shares = useSyncExternalStore(never, canShare, () => false);
  const text = useRef<HTMLParagraphElement>(null);
  // In the dialog that was asking, whose button is gone, or in one that opens with the news (data-autofocus): the focus is on it and a screen reader says it
  useEffect(() => text.current?.focus(), []);
  // Closing the system's sheet is not a failure, and the other two ways are beside it
  const share = () => void navigator.share({ title, url: address }).catch(() => undefined);

  return (
    <>
      <p ref={text} data-autofocus tabIndex={-1} className={`${dialog.news} t-body-md`}>
        {t('done.text')}
      </p>
      <div className={dialog.row}>
        <Button component="a" href={address} data-testid="view-published">
          {t('done.view')}
        </Button>
        {shares && (
          <Button type="button" variant="default" leftSection={<IconShare size={iconSize} aria-hidden="true" />} onClick={share}>
            {t('done.share')}
          </Button>
        )}
        <CopyButton value={address}>
          {({ copied, copy }) => (
            <>
              <Button type="button" variant="default" leftSection={copied ? <IconCheck size={iconSize} aria-hidden="true" /> : <IconCopy size={iconSize} aria-hidden="true" />} onClick={copy}>
                {t('done.copy')}
              </Button>
              <span role="status" className={`${dialog.address} t-body-sm`}>
                {copied && t('done.copied')}
              </span>
            </>
          )}
        </CopyButton>
      </div>
    </>
  );
};
