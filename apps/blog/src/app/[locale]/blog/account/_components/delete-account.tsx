'use client';

import { Button, Modal } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { deleteMyAccount } from './delete-account-action';
import styles from './delete-account.module.css';

// Two steps: the button asks, the dialog says what goes and confirms. `done` is where to land once the account is gone
export const DeleteAccount = ({ done }: { done: string }) => {
  const t = useTranslations('Account.delete');
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const confirm = () =>
    startTransition(async () => {
      const result = await deleteMyAccount();
      if (result.status === 'deleted') window.location.assign(done);
      else setFailed(true);
    });

  return (
    <>
      <Button variant="default" onClick={() => setOpened(true)}>
        {t('open')}
      </Button>
      <Modal opened={opened} onClose={() => setOpened(false)} title={t('confirmTitle')} centered>
        <div className={styles.body}>
          <p className="t-body-md">{t('confirmText')}</p>
          {failed && (
            <p role="alert" className={`${styles.alert} t-body-md`}>
              {t('failed')}
            </p>
          )}
          <div className={styles.row}>
            <Button color="red" loading={pending} onClick={confirm}>
              {t('confirm')}
            </Button>
            <Button variant="default" disabled={pending} onClick={() => setOpened(false)}>
              {t('cancel')}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
};
