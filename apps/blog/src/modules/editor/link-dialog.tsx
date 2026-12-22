'use client';

import { Button, Modal, TextInput } from '@mantine/core';
import type { Editor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import dialog from './dialog.module.css';
import { linkAddress } from './link-address';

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
    const { empty } = editor.state.selection;
    // With nothing selected and no link under the caret, the address itself becomes the text
    if (empty && !current) editor.chain().focus().insertContent({ type: 'text', text: value.trim(), marks: [{ type: 'link', attrs: { href } }] }).run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
  };
  const remove = () => {
    onClose();
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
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

export const LinkDialog = ({ opened, ...props }: Props) => {
  const t = useTranslations('Editor.link');

  return (
    <Modal opened={opened} onClose={props.onClose} title={t('title')} centered returnFocus={false}>
      <LinkForm {...props} />
    </Modal>
  );
};
