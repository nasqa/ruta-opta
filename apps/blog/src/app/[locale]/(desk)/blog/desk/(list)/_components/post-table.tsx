'use client';

import { Button, TextInput } from '@mantine/core';
import { useClipboard, useHotkeys } from '@mantine/hooks';
import { IconCopy, IconExternalLink, IconPencil, IconTrash, IconWorldOff } from '@tabler/icons-react';
import { useFormatter, useLocale, useNow, useTimeZone, useTranslations } from 'next-intl';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { contentLocale } from '@/i18n/routing';
import { ActionsMenu, type DeskItem, type DeskList, minutesFor, PostState, Sheet, type TrashList } from '@/modules/editor';
import { undoTrash } from '@/modules/editor/actions';
import { trashPost, unpublishPost } from '../../_components/desk-actions';
import { Cut, PostLink, Tip, When } from './cells';
import { ColumnHeaders } from './column-headers';
import { ColumnsButton } from './columns-panel';
import { byId, type Cell, type ColumnId, type ListItem, type State, stateOf, widest } from './columns';
import { sayer } from './dates';
import { Pages } from './pages';
import { PhoneView } from './phone-view';
import styles from './post-table.module.css';
import { countOf, filterIds, pageOf, passes, silence, type Spot, withoutUndo } from './spot';
import { watchEdges } from './table-edges';
import table from './table.module.css';
import { useView } from './use-view';
import { cardFields, shownIn, sorted, type View } from './view';
import { viewKey } from './view-store';

type Props = {
  items: ListItem[];
  // How many more there are, by state, that the list did not bring (modules/editor/desk-list.ts)
  beyond: DeskList['beyond'];
  // What the address says about the view, and whether it says anything
  initialView: View;
  addressed: boolean;
  // The filter and the page it says
  initialSpot: Spot;
  trash: TrashList;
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
// A view in the address wins over the kept one, except in how wide the columns are: then it is only worth waiting for that
const waitScript = (addressed: boolean) => `try{const k=localStorage.getItem(${JSON.stringify(viewKey)});if(k${addressed ? "&&k.includes('\"widths\"')" : ''}){const d=document.currentScript.parentElement.dataset;d.waits='';setTimeout(()=>{delete d.waits},3000)}}catch{}`;
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const PostTable = ({ items: initial, beyond, initialView, addressed, initialSpot, trash: initialTrash, links, justTrashed }: Props) => {
  const t = useTranslations('Desk');
  const format = useFormatter();
  const locale = useLocale();
  const { view, look: keep, spot, go, known } = useView({ view: initialView, addressed, spot: initialSpot });
  // The server's own clock first, so that both draw the same words, and then the browser's, minute by minute
  const now = useNow({ updateInterval: 60_000 });
  const say = sayer(now, useTimeZone());
  const desk = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const watch = useCallback((element: HTMLDivElement | null) => {
    scroller.current = element;

    return element ? watchEdges(element) : undefined;
  }, []);
  // What was just done to the list, for a screen reader: one voice for the headers, their menus, "Columnas" and a phone's sheet. `time` makes the same words said again
  const [said, setSaid] = useState({ text: '', time: 0 });
  const tell = (text: string) => setSaid(({ time }) => ({ text, time: time + 1 }));
  const look = (next: View) => {
    keep(next);
    if (next.sort !== view.sort || next.descending !== view.descending) tell(t('look.sorted', { name: t(`look.columns.${next.sort}`), way: t(`look.${byId[next.sort].order}.${next.descending ? 'descending' : 'ascending'}`) }));
  };
  const columnsButton = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  // In the same commit that draws the list as it was kept
  useLayoutEffect(() => {
    if (known) desk.current?.removeAttribute('data-waits');
  }, [known]);
  const [items, setItems] = useState(initial);
  const [trash, setTrash] = useState(initialTrash.items);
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
  const page = pageOf(sorted(found.filter((item) => passes(item, spot.filter)), view, locale), spot.page, view.size);
  // Said of all there are, also of what is not here, but a search answers only for what is
  const more = (filter: Spot['filter']) => (wanted ? 0 : countOf(beyond, filter));
  const columns = shownIn(view);
  // The one date a phone's card has, and the rest of what it leaves out until somebody asks for it
  const card = new Set(shownIn(cardFields(view)));
  const room = useMemo(() => Object.fromEntries(Object.entries(byId).flatMap(([id, column]) => ('cell' in column ? [[id, widest(items, column)]] : []))) as Record<ColumnId, Cell[]>, [items]);
  // The longest a date can be in the language of the page: of a day of each month, as it is written there, with its year
  const longestDate = useMemo(
    () => Array.from({ length: 12 }, (_, month) => format.dateTime(new Date(Date.UTC(2000, month, 28, 17)), { day: 'numeric', month: 'short', year: 'numeric' })).toSorted((one, other) => other.length - one.length)[0],
    [format],
  );
  // Another page is read from its first post. On a desktop the list moves in its own box, and on a phone the page does
  const turn = (to: number) => {
    go({ page: to }, wanted ? null : 'pushState');
    scroller.current?.scrollTo({ top: 0 });
    if (scroller.current && scroller.current.getBoundingClientRect().top < 0) scroller.current.scrollIntoView();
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
    setItems((all) => all.map((each) => (each.id === item.id ? { ...each, status: done.postStatus, updatedAt: done.version, unpublishedAt: done.version, changed: false, canUnpublish: false } : each)));
    setNotice({ text: 'unpublished' });
  };
  const restore = async (id: string) => {
    setProblem(false);
    const result = await undoTrash({ id }).catch(() => null);
    if (result?.status !== 'ok') return setProblem(true);
    // The list is the server's: it says where the post comes back, and as what. The filter, the page and the view are still the ones there were
    window.history.replaceState(null, '', `${window.location.pathname}${withoutUndo(window.location.search)}`);
    window.location.reload();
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
  const whole = (at: string) => format.dateTime(new Date(at), { dateStyle: 'long', timeStyle: 'short' });
  // A phone's card gives every state the room of the longest one in the list, so none of them sends the figures after it to another line (table.module.css)
  const states = [...new Set(room.status.map((cell) => (cell.kind === 'state' ? t(`status.${cell.state}`) : '')))].join('\n');
  // What a state says in short, whole
  const wholeOf: Partial<Record<State, string>> = { changed: t('changedWhole'), returned: t('returnedWhole') };
  // What a row says in short, whole: its state, and the dates it has in sight, with the two that every row's menu says
  const about = (item: ListItem) => {
    const dates = (Object.keys(byId) as (keyof typeof byId)[]).flatMap((id) => {
      const cell = id !== 'title' && (id === 'updated' || id === 'published' || columns.includes(id)) ? byId[id].cell(item) : null;

      return cell?.kind === 'day' ? [t('whole', { name: t(`look.columns.${id}`), date: whole(cell.at) })] : [];
    });

    return [wholeOf[stateOf(item)], ...dates].filter(Boolean).map((line) => (
      <Fragment key={line}>
        {line}
        <br />
      </Fragment>
    ));
  };
  // One way to draw each kind of cell (columns.ts says which column holds which). A figure has its unit on a phone, where there is no header over it
  const unit = (text: React.ReactNode) => <span className={table.unit}>{text}</span>;
  const draw = (cell: Cell) => {
    switch (cell.kind) {
      case 'state':
        return (
          <Tip label={wholeOf[cell.state] ?? ''} off={!wholeOf[cell.state]}>
            <PostState state={cell.state} whole={wholeOf[cell.state]}>
              {t(`status.${cell.state}`)}
            </PostState>
          </Tip>
        );
      case 'count':
        return t.rich(cell.unit, { [cell.unit]: cell.count, unit });
      case 'reading':
        return t('minutes', { minutes: minutesFor(cell.words) });
      case 'day': {
        const when = <When at={cell.at} said={say(new Date(cell.at), !cell.recent)} now={now} />;

        return cell.said ? t.rich(`said.${cell.said}`, { unit, when: () => when }) : when;
      }
      case 'unknown':
        return cell.said ? t.rich(`said.${cell.said}`, { unit, when: () => <span className={table.when}>{t('unknownDate')}</span> }) : <span className={table.when}>{t('unknownDate')}</span>;
      // A name never breaks in two: the line does between one and the next
      case 'names':
        return (
          <Cut text={cell.names.join(', ')}>
            {cell.names.map((name, index) => (
              <Fragment key={name}>
                {index > 0 && ', '}
                <span className={table.author}>{name}</span>
              </Fragment>
            ))}
          </Cut>
        );
      case 'text':
        return <Cut text={cell.text}>{cell.text}</Cut>;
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
      {!known && <script dangerouslySetInnerHTML={{ __html: waitScript(addressed) }} />}
      <div className={styles.tools}>
        <h1 className={`${styles.heading} story-title`}>{t('posts')}</h1>
        <div className={styles.tabs} role="group" aria-label={t('filter')}>
          {filterIds.map((each) => (
            <button
              key={each}
              type="button"
              aria-pressed={spot.filter === each && !showTrash}
              className={`${styles.tab} t-label`}
              onClick={() => {
                if (spot.filter !== each) go({ filter: each });
                setShowTrash(false);
              }}
            >
              {t.rich('tab', { name: t(`tabs.${each}`), count: found.filter((item) => passes(item, each)).length + more(each), number: (count) => <span className={styles.count}>{count}</span> })}
            </button>
          ))}
        </div>
        <TextInput
          ref={searchField}
          className={styles.search}
          type="search"
          aria-label={t('search')}
          placeholder={t('search')}
          value={search}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
            if (spot.page > 1) go({}, 'replaceState');
          }}
        />
        <div className={styles.look}>
          <PhoneView view={view} onChange={look} tell={tell} />
        </div>
        <div className={styles.columns}>
          <ColumnsButton ref={columnsButton} view={view} onChange={look} tell={tell} />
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
        (page.total === 0 ? (
          <div className={`${styles.empty} t-body-md`}>
            <p>{t(silence({ loaded: items.length, beyond, filter: spot.filter, searched: wanted !== '' }), { shown: items.length, count: countOf(beyond, spot.filter) })}</p>
            {wanted && (
              <Button
                type="button"
                variant="default"
                onClick={() => {
                  setSearch('');
                  searchField.current?.focus();
                }}
              >
                {t('clearSearch')}
              </Button>
            )}
          </div>
        ) : (
          // A table to every reader of the screen, on a phone too, where each row is laid out as a card: the roles are written, as a card is not a table's own element.
          // The headers and the rows are in one box and on one grid (table.module.css), so a column is the same width in both, whatever it holds
          <div ref={watch} className={`${table.scroller} ${styles.posts}`}>
            <div role="table" className={table.table} aria-label={t('posts')} data-usual={view.usual || undefined}>
              <div role="rowgroup" className={table.head}>
                <ColumnHeaders view={view} onChange={look} tell={tell} onHide={() => columnsButton.current?.focus()} cell={table.cell} />
              </div>
              {/* Never seen: it gives each column the room of what the whole list has in it (`widest` in columns.ts) */}
              <div className={table.room} aria-hidden="true">
                {columns.map((id) => (
                  <div key={id} className={`${table.cell} t-body-sm`} data-room={id} data-cut={byId[id].cut} data-sized={view.widths[id] ? '' : undefined}>
                    {room[id].map((cell, index) => (
                      <Fragment key={index}>{draw(cell)}</Fragment>
                    ))}
                    {byId[id].order === 'dates' && <span className={table.when}>{longestDate}</span>}
                  </div>
                ))}
              </div>
              <div role="rowgroup" className={table.body}>
                {page.rows.map((item) => {
                  const name = item.title || t('untitled');

                  return (
                    <div key={item.id} role="row" className={table.row}>
                      <div role="cell" className={table.cell} data-column="title">
                        <PostLink href={links.post.replace('id-placeholder', item.id)} name={name} lang={item.title ? contentLocale : undefined} thumbnail={item.thumbnail} />
                      </div>
                      {columns.map((id) => {
                        const cell = byId[id].cell(item);

                        return (
                          <div key={id} role="cell" lang={id === 'label' ? contentLocale : undefined} className={`${table.cell} t-body-sm`} data-column={id} data-cut={byId[id].cut} data-extra={!card.has(id) || undefined} data-states={id === 'status' ? states : undefined} data-end={byId[id].order === 'numbers' || undefined} data-same={(id === 'author' && oneAuthor) || undefined}>
                            {cell && draw(cell)}
                          </div>
                        );
                      })}
                      <div role="cell" className={table.cell} data-column="end">
                        <ActionsMenu name={t('more', { title: name })} groups={actionsOf(item)} about={about(item)} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ))}

      {showTrash && (
        <ul className={styles.list} role="list">
          {trash.map((item) => (
            <li key={item.id} className={styles.row}>
              <div className={styles.what}>
                <span lang={item.title ? contentLocale : undefined} className="t-title">
                  {item.title || t('untitled')}
                </span>
                <span className={`${styles.quiet} t-body-sm`}>{t('trashedOn', { date: format.dateTime(new Date(item.deletedAt), { day: 'numeric', month: 'short', year: 'numeric' }) })}</span>
              </div>
              <Button className={styles.restore} type="button" size="compact-md" variant="default" aria-label={t('restoreLabel', { title: item.title || t('untitled') })} onClick={() => void restore(item.id)}>
                {t('restore')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {(trash.length > 0 || page.total > 0 || beyond.length > 0) && (
        <div className={styles.foot}>
          {trash.length > 0 && (
            <button type="button" aria-pressed={showTrash} className={`${styles.tab} t-body-sm`} onClick={() => setShowTrash((before) => !before)}>
              {t('bin', { count: trash.length + initialTrash.beyond })}
            </button>
          )}
          {!showTrash && countOf(beyond, 'all') > 0 && <p className={`${styles.note} t-body-sm`}>{t('beyond', { shown: items.length, total: items.length + countOf(beyond, 'all') })}</p>}
          {showTrash && initialTrash.beyond > 0 && <p className={`${styles.note} t-body-sm`}>{t('beyondTrash', { shown: trash.length, total: trash.length + initialTrash.beyond })}</p>}
          {!showTrash && page.total > 0 && <Pages {...page} total={page.total + more(spot.filter)} size={view.size} onPage={turn} onSize={(size) => look({ ...view, size })} />}
        </div>
      )}

      <div role="status" className={table.said}>
        <span key={said.time}>{said.text}</span>
      </div>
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
