'use client';

import { Drawer } from '@mantine/core';
import { useTranslations } from 'next-intl';
import { SignInPanel } from './sign-in-panel';
import type { SheetProps } from './sign-in-sheet';

// A bottom sheet on every width: the form is short, and on a phone it sits where the thumb is
const SignInSheetBody = ({ opened, onClose, next }: SheetProps) => {
  const t = useTranslations('SignIn');

  return (
    <Drawer opened={opened} onClose={onClose} position="bottom" title={t('sheetTitle')} size="auto" radius="lg">
      <SignInPanel next={next} />
    </Drawer>
  );
};

export default SignInSheetBody;
