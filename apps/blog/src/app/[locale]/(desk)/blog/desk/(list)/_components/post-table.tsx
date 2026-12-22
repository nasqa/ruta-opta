'use client';

import { Button, Modal, TextInput } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import type { DeskItem, TrashItem } from '@/modules/editor';
import { undoTrash } from '@/modules/editor/actions';
import { trashPost } from '../../_components/desk-actions';
import styles from './post-table.module.css';

const tabs = { all: null, drafts: ['draft', 'unpublished'], review: ['in_review'], published: ['published'] } as const;
type Tab = keyof typeof tabs;
type Props = {
  items: DeskItem[];
  trash: TrashItem[];
  // `write` opens a blank sheet; `post` has `id-placeholder` where the post's id goes
  links: { write: string; post: string };
  // A post that the editor's own screen has just sent to the trash: undo is offered here
  justTrashed: string | null;
};

const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const inTab = (item: DeskItem, tab: Tab) => tabs[tab] === null || tabs[tab].some((status) => status === item.status);

export const PostTable = ({ items: initial, trash: initialTrash, links, justTrashed }: Props) => {
  const t = useTranslations('Desk');
  const format = useFormatter();
  const [items, setItems] = useState(initial);
  const [trash, setTrash] = useState(initialTrash);
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [showTrash, setShowTrash] = useState(false);
  const [asking, setAsking] = useState<DeskItem | null>(null);
  const [undo, setUndo] = useState<string | null>(justTrashed);
  const [problem, setProblem] = useState(false);
  useHotkeys([['N', () => window.location.assign(links.write)]]);

  const wanted = plain(search.trim());
  const found = items.filter((item) => plain([item.title, item.label ?? '', ...item.bylines].join(' ')).includes(wanted));
  const shown = found.filter((item) => inTab(item, tab));

  const remove = async (item: DeskItem) => {
    setAsking(null);
    setProblem(false);
    const result = await trashPost({ id: item.id }).catch(() => null);
    if (result?.status !== 'ok') return setProblem(true);
    setItems((all) => all.filter((each) => each.id !== item.id));
    setTrash((all) => [{ id: item.id, title: item.title, deletedAt: new Date().toISOString() }, ...all]);
    setUndo(item.id);
  };
  const restore = async (id: string) => {
    setProblem(false);
    const result = await undoTrash({ id }).catch(() => null);
    if (result?.status !== 'ok') return setProblem(true);
    // The list is the server's: it says where the post comes back, and as what
    window.location.assign(window.location.pathname);
  };

  return (
    <>
      <div className={styles.tools}>
        <div className={styles.tabs} role="group" aria-label={t('filter')}>
          {(Object.keys(tabs) as Tab[]).map((each) => (
            <button
              key={each}
              type="button"
              aria-pressed={tab === each && !showTrash}
              className={`${styles.tab} t-label`}
              onClick={() => {
                setTab(each);
                setShowTrash(false);
              }}
            >
              {t('tab', { name: t(`tabs.${each}`), count: found.filter((item) => inTab(item, each)).length })}
            </button>
          ))}
        </div>
        <TextInput className={styles.search} type="search" aria-label={t('search')} placeholder={t('search')} value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
        <Button component="a" href={links.write} aria-keyshortcuts="N" title={t('writeHint')}>
          {t('write')}
        </Button>
      </div>

      {problem && (
        <p role="alert" className={`${styles.alert} t-body-md`}>
          {t('failed')}
        </p>
      )}

      {!showTrash &&
        (shown.length === 0 ? (
          <p className={`${styles.empty} t-body-md`}>{t(items.length === 0 ? 'empty' : 'nothing')}</p>
        ) : (
          <ul className={styles.list} role="list">
            {shown.map((item) => {
              const name = item.title || t('untitled');

              return (
                <li key={item.id} className={styles.row}>
                  <div className={styles.what}>
                    <a className={`${styles.title} t-title`} href={links.post.replace('id-placeholder', item.id)}>
                      {name}
                    </a>
                    {item.label && <span className={`${styles.quiet} t-body-sm`}>{item.label}</span>}
                  </div>
                  <span className={`${styles.quiet} ${styles.author} t-body-sm`}>{item.bylines.join(', ')}</span>
                  <span className={`${styles.status} t-body-sm`} data-status={item.status}>
                    {t(`status.${item.status}`)}
                  </span>
                  <time className={`${styles.quiet} t-body-sm`} dateTime={item.updatedAt}>
                    {format.dateTime(new Date(item.updatedAt), { day: 'numeric', month: 'short', year: 'numeric' })}
                  </time>
                  {item.canTrash ? (
                    <Button type="button" size="compact-sm" variant="subtle" aria-label={t('trashLabel', { title: name })} onClick={() => (item.status === 'published' ? setAsking(item) : void remove(item))}>
                      {t('trash')}
                    </Button>
                  ) : (
                    <span />
                  )}
                </li>
              );
            })}
          </ul>
        ))}

      {showTrash && (
        <ul className={styles.list} role="list">
          {trash.map((item) => (
            <li key={item.id} className={styles.row}>
              <div className={styles.what}>
                <span className="t-title">{item.title || t('untitled')}</span>
                <span className={`${styles.quiet} t-body-sm`}>{t('trashedOn', { date: format.dateTime(new Date(item.deletedAt), { day: 'numeric', month: 'short', year: 'numeric' }) })}</span>
              </div>
              <Button className={styles.restore} type="button" size="compact-md" variant="default" aria-label={t('restoreLabel', { title: item.title || t('untitled') })} onClick={() => void restore(item.id)}>
                {t('restore')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {trash.length > 0 && (
        <button type="button" aria-pressed={showTrash} className={`${styles.tab} ${styles.bin} t-body-sm`} onClick={() => setShowTrash((before) => !before)}>
          {t('bin', { count: trash.length })}
        </button>
      )}

      <div role="status" className={undo ? styles.toast : undefined}>
        {undo && (
          <>
            <span className="t-body-md">{t('trashed')}</span>
            <Button type="button" size="compact-md" variant="default" onClick={() => void restore(undo)}>
              {t('undo')}
            </Button>
          </>
        )}
      </div>

      <Modal opened={asking !== null} onClose={() => setAsking(null)} title={t('confirm.title')} centered>
        <div className={styles.dialog}>
          <p className="t-body-md">{t('confirm.text')}</p>
          <Button type="button" onClick={() => asking && void remove(asking)}>
            {t('confirm.yes')}
          </Button>
        </div>
      </Modal>
    </>
  );
};
