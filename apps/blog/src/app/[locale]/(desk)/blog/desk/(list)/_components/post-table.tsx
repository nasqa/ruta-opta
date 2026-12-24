'use client';

import { Button, Image, TextInput } from '@mantine/core';
import { useClipboard, useHotkeys } from '@mantine/hooks';
import { IconArrowDown, IconArrowsSort, IconArrowUp, IconCopy, IconExternalLink, IconPencil, IconTrash, IconWorldOff } from '@tabler/icons-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { type DragEvent, Fragment, type ReactNode, useEffect, useRef, useState } from 'react';
import { ActionsMenu, type DeskItem, minutesFor, PostState, Sheet, type TrashItem } from '@/modules/editor';
import { undoTrash } from '@/modules/editor/actions';
import { trashPost, unpublishPost } from '../../_components/desk-actions';
import styles from './post-table.module.css';
import { type ColumnId, type ListItem, moveColumn, numeric, sortBy, sorted, type SortId, type View, withView } from './view';
import { ViewOptions } from './view-options';

const tabs = { all: null, drafts: ['draft', 'unpublished'], review: ['in_review'], published: ['published'] } as const;
type Tab = keyof typeof tabs;
type Props = {
  items: ListItem[];
  // What the address says
  initialView: View;
  trash: TrashItem[];
  // `write` opens a blank sheet; `post` has `id-placeholder` where the post's id goes, and `live` has `slug-placeholder` for its address on the blog
  links: { write: string; post: string; live: string };
  // A post that the editor's own screen has just sent to the trash: undo is offered here
  justTrashed: string | null;
};

const noticeTime = 6000;
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const inTab = (item: DeskItem, tab: Tab) => tabs[tab] === null || tabs[tab].some((status) => status === item.status);

export const PostTable = ({ items: initial, initialView, trash: initialTrash, links, justTrashed }: Props) => {
  const t = useTranslations('Desk');
  const format = useFormatter();
  const locale = useLocale();
  const [view, setView] = useState(initialView);
  // The header that is being dragged, and the one it would go before or after
  const [dragged, setDragged] = useState<ColumnId | null>(null);
  const [target, setTarget] = useState<{ id: ColumnId; after: boolean } | null>(null);
  const [items, setItems] = useState(initial);
  const [trash, setTrash] = useState(initialTrash);
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [showTrash, setShowTrash] = useState(false);
  // A question about a published post: its public address stops working
  const [asking, setAsking] = useState<{ item: DeskItem; to: 'trash' | 'unpublish' } | null>(null);
  // The dialog fades out with the question it had
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: 'trashed' | 'unpublished' | 'copied'; undo?: string } | null>(justTrashed ? { text: 'trashed', undo: justTrashed } : null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const clipboard = useClipboard();
  const [problem, setProblem] = useState(false);
  useHotkeys([['N', () => window.location.assign(links.write)]]);

  const wanted = plain(search.trim());
  const found = items.filter((item) => plain([item.title, item.label ?? '', ...item.bylines].join(' ')).includes(wanted));
  const shown = sorted(found.filter((item) => inTab(item, tab)), view, locale);
  const columns = view.columns.flatMap(({ id, shown: visible }) => (visible ? [id] : []));
  const look = (next: View) => {
    setView(next);
    // The address keeps the view: a reload, a link sent to somebody and the way back from a post find the list as it was left
    window.history.replaceState(null, '', `${window.location.pathname}${withView(window.location.search, next)}`);
  };
  // Whoever sees only what is theirs reads one name on every row: a phone keeps the line for the rest
  const oneAuthor = new Set(items.map(({ bylines }) => bylines.join())).size < 2;

  const settle = async <Result extends { status: string }>(action: Promise<Result>) => {
    setProblem(false);
    setNotice(null);
    setBusy(true);
    const result = await action.catch(() => null);
    setBusy(false);
    setOpen(false);
    setProblem(result?.status !== 'ok');

    return result?.status === 'ok' ? (result as Extract<Result, { status: 'ok' }>) : null;
  };
  const remove = async (item: DeskItem) => {
    if (!(await settle(trashPost({ id: item.id })))) return;
    setItems((all) => all.filter((each) => each.id !== item.id));
    setTrash((all) => [{ id: item.id, title: item.title, deletedAt: new Date().toISOString() }, ...all]);
    setNotice({ text: 'trashed', undo: item.id });
  };
  const unpublish = async (item: DeskItem) => {
    const done = await settle(unpublishPost({ id: item.id, version: item.updatedAt }));
    if (!done) return;
    setItems((all) => all.map((each) => (each.id === item.id ? { ...each, status: done.postStatus, updatedAt: done.version, changed: false, canUnpublish: false } : each)));
    setNotice({ text: 'unpublished' });
  };
  const restore = async (id: string) => {
    setProblem(false);
    const result = await undoTrash({ id }).catch(() => null);
    if (result?.status !== 'ok') return setProblem(true);
    // The list is the server's: it says where the post comes back, and as what
    window.location.assign(window.location.pathname);
  };

  const ask = (question: NonNullable<typeof asking>) => {
    setAsking(question);
    setOpen(true);
  };
  const actionsOf = (item: DeskItem) => {
    const live = item.status === 'published' && item.slug ? links.live.replace('slug-placeholder', item.slug) : null;

    return [
      [
        { id: 'edit', icon: IconPencil, label: t('edit'), run: () => window.location.assign(links.post.replace('id-placeholder', item.id)) },
        ...(live
          ? [
              { id: 'view', icon: IconExternalLink, label: t('view'), run: () => window.location.assign(live) },
              {
                id: 'copy',
                icon: IconCopy,
                label: t('copy'),
                run: () => {
                  clipboard.copy(new URL(live, window.location.origin).href);
                  setNotice({ text: 'copied' });
                },
              },
            ]
          : []),
      ],
      [
        ...(item.canUnpublish ? [{ id: 'unpublish', icon: IconWorldOff, label: t('unpublish'), run: () => ask({ item, to: 'unpublish' }) }] : []),
        ...(item.canTrash ? [{ id: 'trash', icon: IconTrash, label: t('trash'), danger: true, off: busy, run: () => (item.status === 'published' ? ask({ item, to: 'trash' }) : void remove(item)) }] : []),
      ],
    ];
  };
  // The year is said only when it is another one
  const day = (value: string) => {
    const date = new Date(value);
    return <time dateTime={value}>{format.dateTime(date, { day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}</time>;
  };
  // A figure has its unit on a phone, where there is no header over it
  const cells: Record<ColumnId, (item: ListItem) => ReactNode> = {
    status: (item) => (
      <PostState status={item.status} pending={item.changed && t('changed')}>
        {t(`status.${item.status}`)}
      </PostState>
    ),
    words: ({ words }) => t.rich('words', { words, unit: (text) => <span className={styles.unit}>{text}</span> }),
    // Nothing written is nothing to read, whatever the least a reader is told
    reading: ({ words }) => words > 0 && t('minutes', { minutes: minutesFor(words) }),
    updated: (item) => day(item.updatedAt),
    // A name never breaks in two: the line does between one and the next
    author: ({ bylines }) =>
      bylines.map((name, index) => (
        <Fragment key={name}>
          {index > 0 && ', '}
          <span className={styles.author}>{name}</span>
        </Fragment>
      )),
    label: (item) => item.label,
    published: (item) =>
      item.publishedAt && (
        <>
          <span className={styles.unit}>{t('publishedOn')} </span>
          {day(item.publishedAt)}
        </>
      ),
    support: ({ support }) => support !== null && t.rich('support', { support, unit: (text) => <span className={styles.unit}>{text}</span> }),
  };
  const sortable = (id: SortId) => {
    const active = view.sort === id;
    const Arrow = active ? (view.descending ? IconArrowDown : IconArrowUp) : IconArrowsSort;

    return (
      <button type="button" className={`${styles.sort} t-label`} data-active={active || undefined} onClick={() => look(sortBy(view, id))}>
        {t(`look.columns.${id}`)}
        <Arrow size={16} aria-hidden="true" />
      </button>
    );
  };
  const orderOf = (id: SortId) => (view.sort === id ? (view.descending ? 'descending' : 'ascending') : undefined);
  // A header is dragged to its new place, and the options have the same move as buttons
  const over = (id: ColumnId) => (event: DragEvent<HTMLElement>) => {
    if (!dragged) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    setTarget({ id, after: event.clientX > box.left + box.width / 2 });
  };
  const release = () => {
    setDragged(null);
    setTarget(null);
  };
  const drop = () => {
    if (dragged && target && dragged !== target.id) {
      const rest = view.columns.filter(({ id }) => id !== dragged);
      look(moveColumn(view, dragged, rest.findIndex(({ id }) => id === target.id) + Number(target.after)));
    }
    release();
  };
  // The row that had the focus is gone: what can be done about it is next
  const undo = notice?.undo;
  useEffect(() => {
    if (undo) undoButton.current?.focus();
  }, [undo]);
  // What only informs leaves by itself; what can be undone waits
  useEffect(() => {
    if (!notice || notice.undo) return;
    const timer = window.setTimeout(() => setNotice(null), noticeTime);
    return () => window.clearTimeout(timer);
  }, [notice]);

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
              {t.rich('tab', { name: t(`tabs.${each}`), count: found.filter((item) => inTab(item, each)).length, number: (count) => <span className={styles.count}>{count}</span> })}
            </button>
          ))}
        </div>
        <TextInput className={styles.search} type="search" aria-label={t('search')} placeholder={t('search')} value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
        <div className={styles.look}>
          <ViewOptions view={view} onChange={look} />
        </div>
        <Button className={styles.write} component="a" href={links.write} aria-keyshortcuts="N" title={t('writeHint')} leftSection={<IconPencil size={20} aria-hidden="true" />}>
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
          // A table to every reader of the screen, a phone's rows included: the roles are written because a stylesheet that lays a table out as something else takes them away
          <table role="table" className={styles.table} aria-label={t('posts')}>
            <thead role="rowgroup">
              <tr role="row">
                <th role="columnheader" scope="col" aria-sort={orderOf('title')}>
                  {sortable('title')}
                </th>
                {columns.map((id) => (
                  <th
                    key={id}
                    role="columnheader"
                    scope="col"
                    aria-sort={orderOf(id)}
                    data-column={id}
                    data-number={numeric.has(id) || undefined}
                    data-dragged={dragged === id || undefined}
                    data-target={target?.id === id && dragged !== id ? (target.after ? 'after' : 'before') : undefined}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', id);
                      setDragged(id);
                    }}
                    onDragOver={over(id)}
                    onDrop={(event) => {
                      event.preventDefault();
                      drop();
                    }}
                    onDragEnd={release}
                  >
                    {sortable(id)}
                  </th>
                ))}
                <th role="columnheader" scope="col">
                  <span className={styles.hidden}>{t('actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {shown.map((item) => {
                const name = item.title || t('untitled');

                return (
                  <tr key={item.id} role="row">
                    <td role="cell" data-column="title">
                      <div className={styles.what}>
                        <a className={`${styles.title} t-title`} href={links.post.replace('id-placeholder', item.id)}>
                          <span className={styles.lines}>{name}</span>
                        </a>
                        {/* The cover, for the eye: the title beside it is the link and says what it is. A plain img, as the address is private and never optimised */}
                        {item.thumbnail && <Image className={styles.thumbnail} src={item.thumbnail} alt="" loading="lazy" />}
                      </div>
                    </td>
                    {columns.map((id) => (
                      <td key={id} role="cell" className="t-body-sm" data-column={id} data-number={numeric.has(id) || undefined} data-same={(id === 'author' && oneAuthor) || undefined}>
                        {cells[id](item)}
                      </td>
                    ))}
                    <td role="cell" data-column="actions">
                      <ActionsMenu name={t('more', { title: name })} groups={actionsOf(item)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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

      <div role="status" className={notice ? styles.toast : undefined}>
        {notice && <span className="t-body-md">{t(notice.text)}</span>}
        {undo && (
          <Button ref={undoButton} type="button" size="compact-md" variant="default" onClick={() => void restore(undo)}>
            {t('undo')}
          </Button>
        )}
      </div>

      <Sheet opened={open} onClose={() => setOpen(false)} title={t(asking?.to === 'unpublish' ? 'unpublishDialog.title' : 'confirm.title')}>
        <div className={styles.dialog}>
          <p className="t-body-md">{t(asking?.to === 'unpublish' ? 'unpublishDialog.text' : 'confirm.text')}</p>
          <Button type="button" loading={busy} onClick={() => asking && void (asking.to === 'unpublish' ? unpublish(asking.item) : remove(asking.item))}>
            {t(asking?.to === 'unpublish' ? 'unpublishDialog.yes' : 'confirm.yes')}
          </Button>
        </div>
      </Sheet>
    </>
  );
};
