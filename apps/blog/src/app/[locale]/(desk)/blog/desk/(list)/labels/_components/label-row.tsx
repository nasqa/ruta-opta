'use client';

import { TextInput } from '@mantine/core';
import { useMounted } from '@mantine/hooks';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import type { LabelName, NameResult } from '@/modules/editor';
import { nameLabelInEnglish } from '@/modules/editor/actions';
import { contentLocale } from '@/i18n/routing';
import styles from './labels.module.css';

type Said = 'saving' | 'saved' | 'cleared' | Extract<NameResult, { status: 'error' }>['error'];
const fine: readonly Said[] = ['saving', 'saved', 'cleared'];

// Leaving the field or pressing Enter saves it: there is no button. What could not be saved stays written, with the reason under it
export const LabelRow = ({ label }: { label: LabelName }) => {
  const t = useTranslations('Labels');
  // Nothing can be typed until the page answers: an Enter before that would be lost, and nobody told
  const ready = useMounted();
  const [name, setName] = useState(label.english);
  const [said, setSaid] = useState<Said | null>(null);
  // The last name sent: Enter and then leaving the field send it once
  const sent = useRef(label.english);

  const save = async () => {
    const next = name.replace(/\s+/g, ' ').trim();
    if (next === sent.current) return;
    sent.current = next;
    setSaid('saving');
    const result = await nameLabelInEnglish({ id: label.id, name: next }).catch((): NameResult => ({ status: 'error', error: 'unavailable' }));
    // A newer name is on its way: its answer is the one to show
    if (sent.current !== next) return;
    if (result.status === 'ok') return setSaid(next ? 'saved' : 'cleared');
    sent.current = '\n';
    setSaid(result.error);
  };
  const problem = said && !fine.includes(said) ? t(`said.${said}`) : null;

  return (
    <li className={styles.row}>
      <p className={`${styles.name} t-label`} lang={contentLocale}>
        {label.name}
      </p>
      <div>
        <TextInput
          aria-label={t('field', { name: label.name })}
          placeholder={t('placeholder')}
          lang="en"
          value={name}
          readOnly={!ready}
          error={problem}
          onChange={(event) => {
            setName(event.currentTarget.value);
            setSaid(null);
          }}
          onBlur={() => void save()}
          onKeyDown={(event) => event.key === 'Enter' && !event.nativeEvent.isComposing && void save()}
        />
        <p role="status" className={`${styles.said} t-body-sm`}>
          {said && !problem && t(`said.${said}`)}
        </p>
      </div>
    </li>
  );
};
