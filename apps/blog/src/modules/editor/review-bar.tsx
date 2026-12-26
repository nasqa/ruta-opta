'use client';

import { Button, Textarea } from '@mantine/core';
import { IconArrowBackUp, IconLanguage, IconPencil } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { returnPost } from './actions';
import { limits } from './constants';
import dialog from './dialog.module.css';
import type { StepResult } from './dto';
import { EditorBar, type OtherLanguage, type ThemeSlots } from './editor-bar';
import bar from './editor-bar.module.css';
import { PublishDialog } from './publish-dialog';
import { announcePublished } from './published-news';
import type { Missing } from './readiness';
import { Sheet } from './sheet';

type Props = {
  postId: string;
  revisionId: string;
  title: string;
  everPublished: boolean;
  publishAction: (input: unknown) => Promise<StepResult>;
  // `live` has `slug-placeholder` where the post's slug goes, known only once it is published
  links: { desk: string; edit: string; live: string };
  theme: ThemeSlots;
  language: OtherLanguage;
};

const ready = () => Promise.resolve(true);

// The bar over a submitted text: publish exactly what is on the screen, or send it back with a note. Once published there is nothing to review, the route draws the editor
// in its place, and that one gives the news
export const ReviewBar = ({ postId, revisionId, title, everPublished, publishAction, links, theme, language }: Props) => {
  const t = useTranslations('Editor');
  const [open, setOpen] = useState<'publish' | 'return' | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [missing, setMissing] = useState<Missing[]>([]);
  const close = () => {
    setOpen(null);
    setProblem(null);
  };

  const run = async (step: Promise<StepResult>, done: (result: Extract<StepResult, { status: 'ok' }>) => void) => {
    setBusy(true);
    setProblem(null);
    const result = await step.catch((): StepResult => ({ status: 'error', error: 'unavailable' }));
    if (result.status === 'ok') return done(result);
    setBusy(false);
    setMissing(result.missing ?? []);
    setProblem(t(result.error === 'conflict' ? 'review.newer' : `errors.${result.error}`));
  };
  const sendBack = (event: FormEvent) => {
    event.preventDefault();
    if (note.trim()) void run(returnPost({ id: postId, revisionId, note }), () => window.location.assign(links.desk));
  };

  return (
    <>
      <EditorBar
        back={links.desk}
        status="in_review"
        theme={theme}
        actions={
          <span className={bar.onDesktop}>
            <Button component="a" href={links.edit} variant="subtle">
              {t('review.edit')}
            </Button>
            <Button type="button" variant="default" onClick={() => setOpen('return')}>
              {t('review.return')}
            </Button>
          </span>
        }
        menu={{
          phoneOnly: true,
          groups: [
            [
              { id: 'edit', icon: IconPencil, label: t('review.edit'), run: () => window.location.assign(links.edit) },
              { id: 'return', icon: IconArrowBackUp, label: t('review.return'), run: () => setOpen('return') },
            ],
            [{ id: 'language', icon: IconLanguage, label: language.name, lang: language.language, run: () => window.location.assign(language.self) }],
          ],
        }}
        primary={
          <Button type="button" onClick={() => setOpen('publish')}>
            {t('actions.publish')}
          </Button>
        }
      />
      <Sheet opened={open === 'return'} onClose={close} title={t('review.returnTitle')}>
        <form className={dialog.body} onSubmit={sendBack}>
          <Textarea label={t('review.note')} autosize minRows={3} maxLength={limits.note} value={note} onChange={(event) => setNote(event.currentTarget.value)} data-autofocus required withAsterisk={false} />
          {problem && (
            <p role="alert" className={`${dialog.alert} t-body-md`}>
              {problem}
            </p>
          )}
          <div className={dialog.row}>
            <Button type="submit" loading={busy} disabled={!note.trim()}>
              {t('review.send')}
            </Button>
          </div>
        </form>
      </Sheet>
      <PublishDialog
        opened={open === 'publish'}
        onClose={close}
        postId={postId}
        revisionId={revisionId}
        mode={everPublished ? 'republish' : 'publish'}
        missing={missing}
        busy={busy}
        error={problem}
        settled={ready}
        onConfirm={() => void run(publishAction({ id: postId, revisionId }), ({ slug }) => slug && announcePublished(postId, title, links.live, slug))}
      />
    </>
  );
};
