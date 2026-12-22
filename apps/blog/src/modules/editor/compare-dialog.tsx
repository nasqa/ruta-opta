'use client';

import { Button, Modal } from '@mantine/core';
import { useFormatter, useTranslations } from 'next-intl';
import dialog from './dialog.module.css';
import type { VersionText } from './dto';

type Side = { name: string; text: VersionText; action?: { label: string; onClick: () => void } };
type Props = { opened: boolean; title: string; sides: [Side, Side] | null; busy: boolean; error?: string | null; onClose?: () => void };

// Two versions of the text side by side, the lines one has and the other does not marked, and a button under each that has something to do
export const CompareDialog = ({ opened, title, sides, busy, error, onClose }: Props) => {
  const t = useTranslations('Editor.compare');
  const format = useFormatter();

  return (
    <Modal opened={opened && sides !== null} onClose={onClose ?? (() => undefined)} title={title} size="xl" centered withCloseButton={Boolean(onClose)} closeOnEscape={Boolean(onClose)} closeOnClickOutside={Boolean(onClose)}>
      <div className={dialog.body}>
        {error && (
          <p role="alert" className={`${dialog.alert} t-body-md`}>
            {error}
          </p>
        )}
        <div className={dialog.sides}>
          {sides?.map(({ name, text, action }, index) => {
            const other = sides[index === 0 ? 1 : 0].text;
            const lines = new Set(other.lines);
            const when = format.dateTime(new Date(text.at), { dateStyle: 'medium', timeStyle: 'short' });

            return (
              <section key={name} className={dialog.side} aria-label={name}>
                <h3 className="t-title">{name}</h3>
                <p className={`${dialog.meta} t-body-sm`}>{text.by ? t('by', { when, name: text.by }) : when}</p>
                {action && (
                  <Button type="button" variant={index === 0 ? 'filled' : 'default'} disabled={busy} onClick={action.onClick}>
                    {action.label}
                  </Button>
                )}
                <p className={`${text.title === other.title ? '' : dialog.changed} t-heading-sm`}>{text.title || t('untitled')}</p>
                {text.lines.map((line, position) => (
                  <p key={position} className={`${lines.has(line) ? '' : dialog.changed} t-body-md`}>
                    {line}
                  </p>
                ))}
              </section>
            );
          })}
        </div>
      </div>
    </Modal>
  );
};
