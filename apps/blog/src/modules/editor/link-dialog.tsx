'use client';

import { Button, TextInput } from '@mantine/core';
import type { Editor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { inText } from './blocks';
import dialog from './dialog.module.css';
import { linkAddress } from './link-address';
import { Sheet } from './sheet';

type Props = { editor: Editor; opened: boolean; onClose: () => void };

const LinkForm = ({ editor, onClose }: Omit<Props, 'opened'>) => {
  const t = useTranslations('Editor.link');
  const current = String(editor.getAttributes('link').href ?? '');
  const [value, setValue] = useState(current.replace(/^(mailto|tel):/, ''));
  const [invalid, setInvalid] = useState(false);

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const href = linkAddress(value);
    if (!href) return setInvalid(true);
    onClose();
    const chain = inText(editor);
    const { empty } = editor.state.selection;
    // With nothing selected and no link under the caret, the address itself becomes the text
    if (empty && !current) chain.insertContent({ type: 'text', text: value.trim(), marks: [{ type: 'link', attrs: { href } }] }).run();
    else chain.extendMarkRange('link').setLink({ href }).run();
  };
  const remove = () => {
    onClose();
    inText(editor).extendMarkRange('link').unsetLink().run();
  };

  return (
    <form className={dialog.body} noValidate onSubmit={apply}>
      <TextInput label={t('label')} placeholder={t('placeholder')} value={value} error={invalid ? t('invalid') : undefined} onChange={(event) => setValue(event.currentTarget.value)} data-autofocus autoCapitalize="none" spellCheck={false} />
      <div className={dialog.row}>
        <Button type="submit">{t('apply')}</Button>
        {current && (
          <Button type="button" variant="default" onClick={remove}>
            {t('remove')}
          </Button>
        )}
      </div>
    </form>
  );
};

export const LinkDialog = ({ opened, editor, onClose }: Props) => {
  const t = useTranslations('Editor.link');
  // However it closes, the writer goes on in the text
  const close = () => {
    onClose();
    editor.view.focus();
  };

  return (
    <Sheet opened={opened} onClose={close} title={t('title')} returnFocus={false}>
      <LinkForm editor={editor} onClose={onClose} />
    </Sheet>
  );
};
