'use client';

import { Button, Image, TextInput } from '@mantine/core';
import { useClipboard, useHotkeys } from '@mantine/hooks';
import { IconCopy, IconExternalLink, IconPencil, IconPhoto, IconTrash, IconWorldOff } from '@tabler/icons-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Fragment, type UIEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActionsMenu, type DeskItem, minutesFor, PostState, Sheet, type TrashItem } from '@/modules/editor';
import { undoTrash } from '@/modules/editor/actions';
import { trashPost, unpublishPost } from '../../_components/desk-actions';
import { ColumnHeaders } from './column-headers';
import { byId, type Cell, type ListItem } from './columns';
import { PhoneView } from './phone-view';
import styles from './post-table.module.css';
import table from './table.module.css';
import { useView } from './use-view';
import { shownIn, sorted, type View } from './view';
import { viewKey } from './view-store';

const tabs = { all: null, drafts: ['draft', 'unpublished'], review: ['in_review'], published: ['published'] } as const;
type Tab = keyof typeof tabs;
type Props = {
  items: ListItem[];
  // What the address says about the view, and whether it says anything
  initialView: View;
  addressed: boolean;
  trash: TrashItem[];
  // `write` opens a blank sheet; `post` has `id-placeholder` where the post's id goes, and `live` has `slug-placeholder` for its address on the blog
  links: { write: string; post: string; live: string };
  // A post that the editor's own screen has just sent to the trash: undo is offered here
  justTrashed: string | null;
};

const noticeTime = 6000;
// Runs while the HTML parses, before anything of the list is painted. The server drew the list as it comes, because it cannot know what this browser kept: when
// something is kept, the list waits out of sight for the moment React learns it, so it is seen once, as the writer left it, and nothing moves afterwards. The
// room it takes is already there. Nothing is kept for most people, and for them, as without JavaScript, the server's list is the list
// It waits three seconds at most: if the page's scripts never come, the list is shown as the server drew it, and every post is still a link
const waitScript = `try{if(localStorage.getItem(${JSON.stringify(viewKey)})){const d=document.currentScript.parentElement.dataset;d.waits='';setTimeout(()=>{delete d.waits},3000)}}catch{}`;
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const inTab = (item: DeskItem, tab: Tab) => tabs[tab] === null || tabs[tab].some((status) => status === item.status);

export const PostTable = ({ items: initial, initialView, addressed, trash: initialTrash, links, justTrashed }: Props) => {
  const t = useTranslations('Desk');
  const format = useFormatter();
  const locale = useLocale();
  const { view, look, known } = useView(initialView, addressed);
  const desk = useRef<HTMLDivElement>(null);
  // In the same commit that draws the list as it was kept
  useLayoutEffect(() => {
    if (known) desk.current?.removeAttribute('data-waits');
  }, [known]);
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
  const columns = shownIn(view);
  // The headers stay under the bar while the page goes by, so they are a box of their own over the rows: when the rows are moved sideways the headers go with them,
  // and the other way round when the focus brings a header into sight
  const head = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const follow = ({ currentTarget: moved }: UIEvent<HTMLDivElement>) => {
    const other = moved === head.current ? body.current : head.current;
    if (other && other.scrollLeft !== moved.scrollLeft) other.scrollLeft = moved.scrollLeft;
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
  // One way to draw each kind of cell (columns.ts says which column holds which). A figure has its unit on a phone, where there is no header over it
  const unit = (text: React.ReactNode) => <span className={table.unit}>{text}</span>;
  const draw = (cell: Cell) => {
    switch (cell.kind) {
      case 'state':
        return (
          <PostState status={cell.status} pending={cell.changed && t('changed')}>
            {t(`status.${cell.status}`)}
          </PostState>
        );
      case 'count':
        return t.rich(cell.unit, { [cell.unit]: cell.count, unit });
      case 'reading':
        return t('minutes', { minutes: minutesFor(cell.words) });
      case 'day':
        return (
          <>
            {cell.said && unit(`${t(cell.said)} `)}
            {day(cell.at)}
          </>
        );
      // A name never breaks in two: the line does between one and the next
      case 'names':
        return cell.names.map((name, index) => (
          <Fragment key={name}>
            {index > 0 && ', '}
            <span className={table.author}>{name}</span>
          </Fragment>
        ));
      case 'text':
        return cell.text;
    }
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
    // `data-waits` is the script's, so React is told not to mind it
    <div ref={desk} className={styles.desk} suppressHydrationWarning>
      {/* Only in the page the server sends: a script that React draws in the browser never runs, and there the kept view is known at once */}
      {!addressed && !known && <script dangerouslySetInnerHTML={{ __html: waitScript }} />}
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
          <PhoneView view={view} onChange={look} />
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
          // A table to every reader of the screen, on a phone too, where each row is laid out as a card: the roles are written, as these are not a table's own elements.
          // They are not because the headers and the rows are two boxes (see `follow`), and a column is as wide in one as in the other only if its width is its own
          <div role="table" className={`${table.table} ${styles.posts}`} aria-label={t('posts')}>
            <div ref={head} role="rowgroup" className={table.head} onScroll={follow}>
              <ColumnHeaders view={view} onChange={look} cell={table.cell} />
            </div>
            <div ref={body} role="rowgroup" className={table.body} onScroll={follow}>
              {shown.map((item) => {
                const name = item.title || t('untitled');

                return (
                  <div key={item.id} role="row" className={table.row}>
                    <div role="cell" className={table.cell} data-column="title">
                      {/* The cover leads the row, for the eye that looks for a post by its photo: the title beside it says what it is, and both are the link. A plain
                          img, as the address is private and never optimised. A post without one keeps the place, so every title starts at the same edge */}
                      <a className={`${table.title} t-title`} href={links.post.replace('id-placeholder', item.id)}>
                        {item.thumbnail ? (
                          <Image className={table.cover} src={item.thumbnail} alt="" loading="lazy" />
                        ) : (
                          <span className={table.cover} data-none="">
                            <IconPhoto size={20} aria-hidden="true" />
                          </span>
                        )}
                        <span className={table.lines}>{name}</span>
                      </a>
                    </div>
                    {columns.map((id) => {
                      const cell = byId[id].cell(item);

                      return (
                        <div key={id} role="cell" className={`${table.cell} t-body-sm`} data-column={id} data-width={byId[id].width} data-end={byId[id].order === 'numbers' || undefined} data-same={(id === 'author' && oneAuthor) || undefined}>
                          {cell && draw(cell)}
                        </div>
                      );
                    })}
                    <div role="cell" className={table.cell} data-column="end">
                      <ActionsMenu name={t('more', { title: name })} groups={actionsOf(item)} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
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
    </div>
  );
};
