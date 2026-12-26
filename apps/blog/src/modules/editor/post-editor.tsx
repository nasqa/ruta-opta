'use client';

import { Button, Textarea, VisuallyHidden } from '@mantine/core';
import { IconAdjustmentsHorizontal, IconArrowBackUp, IconEye, IconCloudCheck, IconCloudOff, IconCloudUp, IconHistory, IconKeyboard, IconLanguage, IconPalette, IconPhotoOff, IconSearch, IconTrash, IconWorldOff } from '@tabler/icons-react';
import type { JSONContent } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import { type Editor, EditorContent, useEditor } from '@tiptap/react';
import { useFormatter, useTranslations } from 'next-intl';
import { type ChangeEvent, type DragEvent, type MouseEvent, type ReactNode, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { contentLocale } from '@/i18n/routing';
import { addLabel, savePost, submitPost, undoTrash, withdrawPost } from './actions';
import type { Action } from './actions-menu';
import { BlockHandle, type HandleKeys } from './block-handle';
import { type TextBlock, clearFormatting, edgeNear, inText, itemAt, placeBlocks, toggleKind } from './blocks';
import { plainBody, withLastLine } from './body-images';
import { CompareDialog } from './compare-dialog';
import { limits } from './constants';
import dialog from './dialog.module.css';
import type { DeskPost, EditorCover, EditorError, StepResult, TaxonomyOptions, TermOption, TrashResult, WithdrawResult } from './dto';
import { EditorBar, type OtherLanguage, type ThemeSlots } from './editor-bar';
import bar from './editor-bar.module.css';
import { editorExtensions } from './editor-extensions';
import { CountLine } from './count-line';
import { DeskToolbar } from './desk-toolbar';
import { FindBar } from './find-bar';
import { HistorySection } from './history-section';
import { ImageWithdraw } from './image-withdraw';
import { type InsertKeys, InsertMenu } from './insert-menu';
import { LinkDialog } from './link-dialog';
import { LinkMenu } from './link-menu';
import { Notices } from './notices';
import { ownKeys } from './own-keys';
import { cleanPaste } from './paste';
import { PhotoContext } from './photo-context';
import { type UploadPhoto, createPhotoStore } from './photo-store';
import styles from './post-editor.module.css';
import { PhoneToolbar } from './phone-toolbar';
import { type Details, PropertiesPanel } from './properties-panel';
import { type Blocker, PublishDialog } from './publish-dialog';
import { announcePublished, forgetPublished, usePublished } from './published-news';
import { missingFor } from './readiness';
import { Sheet } from './sheet';
import { smallIcon } from './sheet';
import { SheetCover } from './sheet-cover';
import { ShortcutsSheet } from './shortcuts-sheet';
import { SidePanel } from './side-panel';
import { deriveSummary } from './summary';
import { TextFacts } from './text-facts';
import { useAutosave } from './use-autosave';
import { useBlockActions } from './use-block-actions';
import { useCompact, useMedia } from './use-compact';
import { linesOf } from './version-text';

type Props = {
  post: DeskPost;
  options: TaxonomyOptions;
  // The media module sends the photos and the illustrations' review and the public copies of the pictures belong to publishing; this module knows neither, so
  // the route hands in what it needs of them
  uploadPhoto: UploadPhoto;
  accept: string;
  publishAction: (input: unknown) => Promise<StepResult>;
  unpublishAction: (input: unknown) => Promise<StepResult>;
  withdrawImageAction: (input: unknown) => Promise<WithdrawResult>;
  trashAction: (input: unknown) => Promise<TrashResult>;
  // The illustrations panel, rendered by the route (another module's component): shown in the properties when the person may use it
  illustrations?: ReactNode;
  theme: ThemeSlots;
  language: OtherLanguage;
  // What the browser's tab says of a post, with `%s` where its title goes
  tabTitle: string;
  // `live` has `slug-placeholder` where the post's slug goes: it is only known after the first publish, and addresses come from paths.ts
  links: { desk: string; trashed: string; self: string; preview: string; live: string; signIn: string };
};

type Panel = 'properties' | 'versions' | 'illustrations' | 'withdraw';
type Fields = Details & { title: string; summary: string; cover?: { mediaId: string; alt: string } | null };
type Draft = Parameters<typeof missingFor>[0] & { id: string; summary: string; format: Details['format']; cover?: Fields['cover'] };

// The module-level save function the autosave hook reads once
const saveDraft = (draft: Draft, version: string | null, { overOther }: { overOther: boolean }) => savePost({ ...draft, version, overOther });

const toDetails = ({ format, taxonomy }: DeskPost, { labels, territories }: TaxonomyOptions): Details => ({
  format,
  // The first label leads: it is the one over the title
  labels: [...new Set([...(taxonomy.primaryTopicId ? [taxonomy.primaryTopicId] : []), ...taxonomy.termIds])].flatMap((id) => labels.find((label) => label.id === id) ?? []),
  territoryIds: taxonomy.termIds.filter((id) => territories.some((territory) => territory.id === id)),
  authorIds: taxonomy.authorIds,
});

const imagesOf = (files: FileList | undefined | null) => [...(files ?? [])].filter((file) => file.type.startsWith('image/'));
const isFileDrag = (event: DragEvent) => event.dataTransfer.types.includes('Files');
const sameName = (a: string, b: string) => a.localeCompare(b, contentLocale, { sensitivity: 'base' }) === 0;

export const PostEditor = ({ post: initial, options, uploadPhoto, accept, publishAction, unpublishAction, withdrawImageAction, trashAction, illustrations, theme, language, tabTitle, links }: Props) => {
  const t = useTranslations('Editor');
  const format = useFormatter();
  // The post as it was when the screen opened. A Server Action may render the route again, and a blank sheet would then come with another id
  const [post] = useState(initial);
  const [photos] = useState(() => createPhotoStore({ upload: uploadPhoto }));
  const [details, setDetails] = useState(() => toDetails(post, options));
  const fields = useRef<Fields>({ ...details, title: post.title, summary: post.summary });
  const autosave = useAutosave<Draft>(saveDraft, {
    initialVersion: post.version,
    // The blank sheet is a post now: a reload must find it
    onFirstSave: () => window.history.replaceState(null, '', links.self),
    // A cover goes once, with the save that takes it: sent with every later one, it would undo an illustration chosen in the panel meanwhile
    onSaved: ({ cover: sent }) => {
      if (sent !== undefined && fields.current.cover === sent) delete fields.current.cover;
    },
    alsoBusy: photos.uploading,
  });
  const [title, setTitle] = useState(post.title);
  const [summary, setSummary] = useState(post.summary);
  const [labels, setLabels] = useState(options.labels);
  const [labelProblem, setLabelProblem] = useState<string | null>(null);
  const [cover, setCoverState] = useState<EditorCover | null>(post.cover);
  const [pendingCover, setPendingCoverState] = useState<string | null>(null);
  // The same name, for an upload that ends later: it is the cover only if nobody removed or replaced it meanwhile
  const awaited = useRef<string | null>(null);
  const coverAlt = useRef(post.cover?.alt ?? null);
  const [status, setStatus] = useState(post.status);
  const [slug, setSlug] = useState(post.slug);
  const [changed, setChanged] = useState(post.unpublishedChanges || post.changedSinceSubmit);
  const [started, setStarted] = useState(post.version !== null);
  const [derived, setDerived] = useState(() => deriveSummary(post.body));
  const wide = useMedia('(min-width: 62em)');
  // Where the bar has room for the length of the text and the preview too, in a language with longer words as well: under this they are behind the "…"
  const roomy = useMedia('(min-width: 80em)');
  // A phone: its own toolbar over the keyboard
  const compact = useCompact();
  const [panel, setPanel] = useState<Panel | null>(null);
  // It fades out with what it had
  const [lastPanel, setLastPanel] = useState<Panel>('properties');
  const [open, setOpen] = useState<'link' | 'shortcuts' | 'submit' | 'publish' | 'unpublish' | 'trash' | null>(null);
  const [finding, setFinding] = useState(false);
  const published = usePublished(post.id);
  const [blockers, setBlockers] = useState<Blocker[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<EditorError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [droppedSeen, setDroppedSeen] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const picking = useRef<'cover' | 'body'>('body');
  const insertKeys = useRef<InsertKeys>(null);
  const handleKeys = useRef<HandleKeys>(null);
  const textArea = useRef<HTMLDivElement>(null);
  // Heard and not seen: what a command did to the text
  const [said, setSaid] = useState('');
  const titleInput = useRef<HTMLTextAreaElement>(null);
  const [extensions] = useState(() => editorExtensions({ placeholder: t('body.placeholder'), emptyTask: t('emptyTask') }));

  const draftOf = (body: JSONContent): Draft => {
    const { labels: chosen, territoryIds, authorIds, ...rest } = fields.current;

    return {
      ...rest,
      id: post.id,
      body: photos.settle(plainBody(body)),
      taxonomy: { authorIds, termIds: [...new Set([...chosen.map((label) => label.id), ...territoryIds])], primaryTopicId: chosen[0]?.id ?? null },
      coverAlt: coverAlt.current,
    };
  };

  const kind = (to: TextBlock) => () => editor && toggleKind(editor, to);
  const pressKey = (view: EditorView, event: KeyboardEvent) => ownKeys({
    text: kind('text'),
    h2: kind('h2'),
    h3: kind('h3'),
    bullets: kind('bullets'),
    numbers: kind('numbers'),
    tasks: kind('tasks'),
    quote: kind('quote'),
    strike: () => editor && inText(editor).toggleStrike().run(),
    link: () => setOpen('link'),
    clear: () => editor && clearFormatting(editor),
    indent: () => editor?.chain().sinkListItem(itemAt(editor.state)).run(),
    outdent: () => editor?.chain().liftListItem(itemAt(editor.state)).run(),
    moveUp: () => blocks.move('up'),
    moveDown: () => blocks.move('down'),
    duplicate: () => blocks.duplicate(),
    block: () => handleKeys.current?.open(),
    find: () => setFinding(true),
    help: () => setOpen('shortcuts'),
    toolbar: () => document.querySelector<HTMLElement>('[role="toolbar"] [data-tool][tabindex="0"]')?.focus(),
  })(view, event);

  const [opening] = useState(() => withLastLine(post.body));
  const editor: Editor | null = useEditor({
    extensions,
    content: opening,
    editable: post.can.edit,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      // The caret stays clear of the bars over the text and of the toolbar over the keyboard
      scrollThreshold: { top: 120, right: 0, bottom: 72, left: 0 },
      scrollMargin: { top: 136, right: 0, bottom: 88, left: 0 },
      attributes: { id: 'post-body', class: `${styles.prose} t-body-lg`, lang: contentLocale, role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('body.label') },
      handleKeyDown: (view, event) => insertKeys.current?.onKeyDown(event) || pressKey(view, event),
      handlePaste: (_view, event) => {
        // A copied photo comes as a file; text copied with its pictures (a document, a web page) comes as HTML, and its words are what matters
        const files = imagesOf(event.clipboardData?.files);
        if (files.length === 0 || event.clipboardData?.getData('text/plain')) return false;
        insertPhotos(files);

        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = imagesOf(event.dataTransfer?.files);
        if (moved || files.length === 0) return false;
        event.preventDefault();
        insertPhotos(files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);

        return true;
      },
      transformPastedHTML: (html) => {
        const pasted = cleanPaste(html, (image) => image.matches('[data-media-id]') || photos.get(image.getAttribute('src') ?? '') !== undefined);
        if (pasted.lostPhotos > 0) setNotice(t('pastedPhotos', { count: pasted.lostPhotos }));

        return pasted.html;
      },
    },
    onUpdate: ({ editor: current }) => {
      const body = current.getJSON();
      setDerived(deriveSummary(body));
      touch(body);
    },
  });

  const blocks = useBlockActions({ editor, say: setSaid });

  function touch(body: JSONContent) {
    setChanged(true);
    setStarted(true);
    autosave.schedule(draftOf(body));
  }
  const edit = (patch: Partial<Fields>) => {
    fields.current = { ...fields.current, ...patch };
    touch(editor?.getJSON() ?? post.body);
  };
  const changeTitle = (typed: string) => {
    const value = typed.replace(/\n/g, ' ');
    setTitle(value);
    document.title = tabTitle.replace('%s', () => value.trim() || t('preview.untitled'));
    edit({ title: value });
  };
  // On a slow phone a title can be typed on the blank sheet before the page has its handlers: it is in the field and nowhere else, until it is read here
  const readEarlyTitle = useEffectEvent(() => {
    const typed = titleInput.current?.value ?? '';
    if (typed && typed !== fields.current.title) changeTitle(typed);
  });
  useEffect(() => readEarlyTitle(), []);
  const changeDetails = (patch: Partial<Details>) => {
    setDetails((before) => ({ ...before, ...patch }));
    edit(patch);
  };

  // Whole, one under the other, between two blocks: under the one the caret is in, or at the edge nearest to where they were let go
  function insertPhotos(files: File[], letGoAt?: number) {
    if (!editor || files.length === 0) return;
    const added = files.map((file) => photos.add(file));
    const pictures = added.map(({ name }) => ({ type: 'image', attrs: { src: name } }));
    const edge = letGoAt === undefined ? undefined : edgeNear(editor.state.doc, letGoAt);
    placeBlocks(editor, pictures, edge === undefined ? undefined : { from: edge, to: edge });
    added.forEach(({ done }) => void done.then((image) => image && !editor.isDestroyed && touch(editor.getJSON())));
  }
  const setPendingCover = (name: string | null) => {
    awaited.current = name;
    setPendingCoverState(name);
  };
  const setCover = (next: EditorCover | null) => {
    setCoverState(next);
    setPendingCover(null);
    coverAlt.current = next?.alt ?? null;
    edit({ cover: next && { mediaId: next.mediaId, alt: next.alt } });
  };
  const uploadCover = (file: File) => {
    const { name, done } = photos.add(file);
    setPendingCover(name);
    void done.then((image) => image && awaited.current === name && setCover({ mediaId: image.mediaId, src: name, alt: '', size: { width: image.width, height: image.height } }));
  };
  const pick = (what: 'cover' | 'body') => {
    picking.current = what;
    picker.current?.click();
  };
  const picked = (event: ChangeEvent<HTMLInputElement>) => {
    const files = imagesOf(event.currentTarget.files);
    event.currentTarget.value = '';
    if (picking.current === 'cover') files.slice(0, 1).forEach(uploadCover);
    else insertPhotos(files);
  };

  // The field gives names. One that is not a label yet becomes one; the field goes back to what it had if that fails
  const changeLabels = async (names: string[]) => {
    setLabelProblem(null);
    const chosen: TermOption[] = [];
    for (const name of names) {
      const known = labels.find((label) => sameName(label.name, name));
      const made = known ? null : await addLabel({ name }).catch(() => null);
      const label = known ?? (made?.status === 'ok' ? made.label : null);
      if (!label) {
        setLabelProblem(t(made?.status === 'error' && made.error === 'limit' ? 'details.labelLimit' : 'details.labelFailed'));
        continue;
      }
      if (!known) setLabels((all) => (all.some((each) => each.id === label.id) ? all : [...all, label]));
      if (!chosen.some((each) => each.id === label.id)) chosen.push(label);
    }
    changeDetails({ labels: chosen });
  };

  // What stands between the text and its readers, from what is on the screen right now
  const findBlockers = (): Blocker[] => [...missingFor(draftOf(editor?.getJSON() ?? post.body)).filter((item) => item !== 'body' || !photos.uploading()), ...(photos.uploading() ? (['photos'] as const) : [])];

  // Saves what is typed, then runs a step that changes the post's state; the step's own version becomes the one later saves start from
  const move = async (step: (input: { id: string; version: string }) => Promise<StepResult>, done?: (result: Extract<StepResult, { status: 'ok' }>) => void) => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    const saved = await autosave.flush();
    const version = autosave.version();
    const result: StepResult = saved && version ? await step({ id: post.id, version }).catch(() => ({ status: 'error', error: 'unavailable' })) : { status: 'error', error: 'unavailable' };
    setBusy(false);
    if (result.status === 'error') {
      if (result.missing) setBlockers(result.missing);
      return setProblem(result.error);
    }
    autosave.adopt(result.version);
    setStatus(result.postStatus);
    setSlug(result.slug);
    setOpen(null);
    if (result.warning) setNotice(t('warnings.cleanup'));
    done?.(result);
  };
  const submit = () => {
    const found = findBlockers();
    setBlockers(found);
    if (found.length > 0) return setOpen('submit');
    void move(submitPost, () => {
      setChanged(false);
      setNotice(t('submitted'));
    });
  };
  const askPublish = () => {
    setProblem(null);
    setBlockers(findBlockers());
    setOpen('publish');
  };
  const fix = (item: Blocker) => {
    setOpen(null);
    if (item === 'authors') openPanel('properties');
    // After the dialog has let go of the focus
    setTimeout(() => {
      if (item === 'title') titleInput.current?.focus();
      if (item === 'body') editor?.commands.focus('end');
      // The badge of the first picture without one opens its field
      if (item === 'alt') document.querySelector<HTMLElement>('[data-missing="photo"]')?.click();
      if (item === 'coverAlt') document.querySelector<HTMLElement>('[data-missing="cover"]')?.click();
      if (item === 'authors') document.querySelector<HTMLElement>('[data-authors] input, [data-authors] button')?.focus();
    }, 250);
  };
  const trash = async () => {
    setBusy(true);
    await autosave.flush();
    const result = await trashAction({ id: post.id }).catch((): TrashResult => ({ status: 'error', error: 'unavailable' }));
    if (result.status === 'ok') return window.location.assign(links.trashed);
    setBusy(false);
    setProblem(result.error);
  };
  const recover = async () => {
    setBusy(true);
    setProblem(null);
    const result = await undoTrash({ id: post.id }).catch((): TrashResult => ({ status: 'error', error: 'unavailable' }));
    if (result.status === 'ok') await autosave.resume();
    else setProblem(result.error);
    setBusy(false);
  };
  const leaveTo = (href: string) => void autosave.flush().then((saved) => saved && window.location.assign(href));
  const follow = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    event.preventDefault();
    leaveTo(href);
  };

  const openPanel = (next: Panel) => {
    setLastPanel(next);
    setPanel(next);
  };

  const live = status === 'published';
  const SaveIcon = autosave.state === 'saved' ? IconCloudCheck : autosave.state === 'saving' || autosave.state === 'unsaved' ? IconCloudUp : IconCloudOff;
  const frozen = !post.can.edit || autosave.state === 'conflict' || autosave.state === 'trashed';
  const liveLink = live && slug ? links.live.replace('slug-placeholder', slug) : null;
  // The one thing to do next: nothing but reading it when what is live is what is here
  const primary = live && (!changed || !post.can.publish) ? 'view' : post.can.publish ? 'publish' : 'submit';
  const primaryLabel = { publish: live ? t('actions.republish') : t('actions.publish'), submit: status === 'in_review' ? t('actions.submitAgain') : t('actions.submit'), view: t('actions.viewLive') }[primary];

  // The narrowest phones have room for one word: both are there and the stylesheet chooses, so it is right in the server's own page. The button's name is the whole one
  const primaryWords = (
    <>
      <span className={bar.long}>{primaryLabel}</span>
      <span className={bar.short} data-word={t(`actions.short.${primary}`)} />
    </>
  );

  const tools = useMemo(
    () => ({ store: photos, imageOf: (mediaId: string) => post.images[mediaId], coverId: cover?.mediaId ?? null, setCover, actions: blocks.onPhoto }),
    // setCover and the actions only touch refs, setters and the editor
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [photos, post, cover?.mediaId, editor],
  );

  const bylines = details.authorIds.flatMap((id) => options.authors.find((author) => author.id === id)?.name ?? []);
  const shownProblem = problem ?? (autosave.state === 'failed' ? autosave.error : null);
  const panels: Record<Panel, { title: string; content: () => ReactNode }> = {
    properties: {
      title: t('actions.properties'),
      content: () => (
        <PropertiesPanel
          details={details}
          labels={labels}
          options={options}
          viewer={post.viewer}
          facts={editor && <TextFacts editor={editor} />}
          summary={summary}
          derivedSummary={derived}
          disabled={frozen}
          labelProblem={labelProblem}
          onChange={changeDetails}
          onLabels={(names) => void changeLabels(names)}
          onSummary={(value) => {
            setSummary(value);
            edit({ summary: value });
          }}
        />
      ),
    },
    versions: { title: t('history.title'), content: () => <HistorySection postId={post.id} settle={async () => ((await autosave.flush()) ? autosave.version() : null)} onRestored={() => window.location.reload()} /> },
    illustrations: { title: t('actions.illustrations'), content: () => illustrations },
    // The server rewrites the draft (the picture is out of it, the version moved): the screen starts over from what is saved
    withdraw: { title: t('withdraw.title'), content: () => <ImageWithdraw images={post.withdrawable} postId={post.id} action={withdrawImageAction} settle={autosave.flush} onWithdrawn={() => window.location.reload()} /> },
  };
  const opens = (which: Panel, icon: Action['icon']): Action => ({ id: which, icon, label: panels[which].title, run: () => openPanel(which) });
  const when = (condition: unknown, action: Action) => (condition ? [action] : []);
  const more: Action[][] = [
    [
      ...when(!wide, opens('properties', IconAdjustmentsHorizontal)),
      ...when(!roomy && started, { id: 'preview', icon: IconEye, label: t('actions.preview'), run: () => leaveTo(links.preview) }),
    ],
    [
      ...when(started, opens('versions', IconHistory)),
      ...when(illustrations, opens('illustrations', IconPalette)),
      ...when(post.can.withdrawImage && post.withdrawable.length > 0, opens('withdraw', IconPhotoOff)),
      ...when(post.can.edit, { id: 'find', icon: IconSearch, label: t('find.title'), shortcut: 'find' as const, run: () => setFinding(true) }),
      ...when(!compact && post.can.edit, { id: 'shortcuts', icon: IconKeyboard, label: t('shortcuts.title'), shortcut: 'help' as const, run: () => setOpen('shortcuts') }),
    ],
    [
      ...when(started && status === 'in_review' && post.can.submit, { id: 'withdrawPost', icon: IconArrowBackUp, label: t('actions.withdraw'), off: busy, run: () => void move(withdrawPost) }),
      ...when(started && live && post.can.publish, { id: 'unpublish', icon: IconWorldOff, label: t('actions.unpublish'), run: () => setOpen('unpublish') }),
      ...when(started && (live ? post.can.publish : post.can.trash), { id: 'trash', icon: IconTrash, label: t('actions.trash'), danger: true, off: busy, run: () => (live ? setOpen('trash') : void trash()) }),
    ],
    // It leaves this document: what is written is saved first, and it stays if that fails
    [{ id: 'language', icon: IconLanguage, label: language.name, lang: language.language, run: () => leaveTo(started ? language.self : language.blank) }],
  ];

  return (
    <div
      className={styles.page}
      data-panel={(wide && panel !== null) || undefined}
      // A photo let go beside the sheet must not make the browser leave the page and open it
      onDragOver={(event) => isFileDrag(event) && event.preventDefault()}
      onDrop={(event) => {
        if (event.defaultPrevented || !isFileDrag(event)) return;
        event.preventDefault();
        if (!frozen) insertPhotos(imagesOf(event.dataTransfer.files), editor?.state.doc.content.size);
      }}
    >
      <EditorBar
        back={links.desk}
        onBack={(event) => follow(event, links.desk)}
        status={status}
        changed={live && changed}
        theme={theme}
        actions={
          wide && (
            <>
              <Button type="button" variant="subtle" aria-expanded={panel === 'properties'} onClick={() => (panel === 'properties' ? setPanel(null) : openPanel('properties'))}>
                {t('actions.properties')}
              </Button>
              {roomy && started && (
                <Button component="a" href={links.preview} variant="subtle" onClick={(event) => follow(event, links.preview)}>
                  {t('actions.preview')}
                </Button>
              )}
            </>
          )
        }
        menu={{ groups: more, about: !roomy && editor && <CountLine editor={editor} /> }}
        primary={
          primary === 'view' ? (
            liveLink && (
              <Button component="a" href={liveLink} className={bar.primary} aria-label={primaryLabel} data-testid="primary">
                {primaryWords}
              </Button>
            )
          ) : (
            <Button type="button" loading={busy} disabled={frozen || (primary === 'submit' && status === 'in_review' && !changed)} onClick={() => (primary === 'publish' ? askPublish() : submit())} className={bar.primary} aria-label={primaryLabel} data-testid="primary">
              {primaryWords}
            </Button>
          )
        }
        tools={
          (!compact || finding) &&
          post.can.edit &&
          editor && (
            <div className={styles.tools}>
              {!compact && <DeskToolbar editor={editor} onLink={() => setOpen('link')} onPhoto={() => pick('body')} />}
              {finding && <FindBar editor={editor} onClose={() => setFinding(false)} say={setSaid} />}
            </div>
          )
        }
      >
        <span role="status" aria-live="polite" className={`${bar.save} t-body-sm`} data-testid="save-state" data-state={autosave.state} data-error={autosave.error ?? undefined}>
          {started && (
            <>
              <SaveIcon size={smallIcon} aria-hidden="true" />
              {t.rich(`save.${autosave.state}`, { more: (words) => <span className={bar.more}>{words}</span> })}
            </>
          )}
        </span>
        {roomy && editor && <CountLine editor={editor} className={bar.count} />}
      </EditorBar>

      <Notices
        problem={shownProblem && open !== 'publish' ? t(`errors.${shownProblem}`) : null}
        notice={notice ?? (autosave.droppedImages > 0 && !droppedSeen ? t('droppedPhotos', { count: autosave.droppedImages }) : null)}
        onClose={() => {
          setNotice(null);
          setProblem(null);
          setDroppedSeen(true);
        }}
      />

      <main className={styles.sheet}>
        {autosave.state === 'signedOut' && (
          <div role="alert" className={`${styles.alert} t-body-md`}>
            <p>{t('signedOut.text')}</p>
            <span className={styles.row}>
              <Button component="a" size="sm" href={links.signIn} target="_blank" rel="noopener">
                {t('signedOut.signIn')}
              </Button>
              <Button type="button" size="sm" variant="default" onClick={() => void autosave.resume()}>
                {t('signedOut.retry')}
              </Button>
            </span>
          </div>
        )}
        {autosave.state === 'trashed' && (
          <div role="alert" className={`${styles.alert} t-body-md`}>
            <p>{t('trashed.text')}</p>
            <span className={styles.row}>
              <Button type="button" size="sm" loading={busy} onClick={() => void recover()}>
                {t('trashed.recover')}
              </Button>
            </span>
          </div>
        )}
        {post.note && status === 'draft' && (
          <aside className={`${styles.note} t-body-md`} aria-label={t('returned')}>
            <p className="t-title">{t('returned')}</p>
            <p>{post.note}</p>
          </aside>
        )}
        <SheetCover cover={cover} pending={pendingCover} store={photos} disabled={frozen} onPick={() => pick('cover')} onDrop={uploadCover} onAlt={(alt) => cover && setCover({ ...cover, alt })} onRemove={() => (pendingCover ? setPendingCover(null) : setCover(null))} />
        <button type="button" className={`${styles.label} t-overline`} onClick={() => openPanel('properties')}>
          {details.labels[0]?.name ?? t('addLabel')}
        </button>
        <Textarea
          ref={titleInput}
          // The browser checks the spelling of the post in the post's language
          lang={title ? contentLocale : undefined}
          classNames={{ input: `${styles.title} story-title` }}
          variant="unstyled"
          autosize
          minRows={1}
          autoFocus={post.version === null}
          aria-label={t('title.label')}
          placeholder={t('title.placeholder')}
          maxLength={limits.title}
          value={title}
          disabled={frozen}
          onChange={(event) => changeTitle(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.metaKey || event.ctrlKey) return;
            event.preventDefault();
            // At once: the focus command alone waits for the next frame, and a fast typist's first letter would stay in the title
            editor?.view.focus();
            editor?.commands.focus('start');
          }}
        />
        {bylines.length > 0 && <p className={`${styles.byline} t-body-sm`}>{t('card.by', { names: format.list(bylines) })}</p>}
        <PhotoContext value={tools}>
          <div ref={textArea} className={styles.body}>
            <EditorContent editor={editor} />
            {post.can.edit && editor && (
              <>
                <LinkMenu editor={editor} onEdit={() => setOpen('link')} />
                {!compact && <BlockHandle editor={editor} area={textArea} actions={blocks.actions} keys={handleKeys} />}
                <InsertMenu editor={editor} compact={compact} say={setSaid} onPhoto={() => pick('body')} keys={insertKeys} />
              </>
            )}
          </div>
        </PhotoContext>
        {compact && post.can.edit && editor && <PhoneToolbar editor={editor} actions={blocks.actions} onLink={() => setOpen('link')} onPhoto={() => pick('body')} />}
        <VisuallyHidden aria-live="polite">{said}</VisuallyHidden>
        <input ref={picker} type="file" accept={accept} multiple hidden onChange={picked} data-testid="photo-file" />
      </main>

      <SidePanel
        opened={panel !== null}
        wide={wide}
        title={panels[lastPanel].title}
        onClose={() => {
          setPanel(null);
          editor?.view.focus();
        }}
      >
        {panels[lastPanel].content()}
      </SidePanel>

      <ShortcutsSheet
        opened={open === 'shortcuts'}
        onClose={() => {
          setOpen(null);
          editor?.view.focus();
        }}
      />
      {editor && <LinkDialog editor={editor} opened={open === 'link'} onClose={() => setOpen(null)} />}
      <PublishDialog
        opened={open === 'submit' || open === 'publish' || published !== null}
        onClose={() => {
          forgetPublished();
          setOpen(null);
          setProblem(null);
        }}
        postId={post.id}
        mode={open === 'submit' ? 'submit' : live ? 'republish' : 'publish'}
        missing={blockers}
        onFix={fix}
        busy={busy}
        error={problem && problem !== 'incomplete' ? t(`errors.${problem}`) : null}
        settled={autosave.flush}
        onConfirm={() =>
          void move(publishAction, ({ slug: address }) => {
            setChanged(false);
            if (address) announcePublished(post.id, title, links.live, address);
          })
        }
        published={published}
      />
      <Sheet opened={open === 'unpublish' || open === 'trash'} onClose={() => setOpen(null)} title={t(open === 'trash' ? 'trashDialog.title' : 'unpublishDialog.title')}>
        <div className={dialog.body}>
          <p className="t-body-md">{t(open === 'trash' ? 'trashDialog.text' : 'unpublishDialog.text')}</p>
          <div className={dialog.row}>
            <Button type="button" loading={busy} onClick={() => void (open === 'trash' ? trash() : move(unpublishAction))}>
              {t(open === 'trash' ? 'trashDialog.confirm' : 'unpublishDialog.confirm')}
            </Button>
          </div>
        </div>
      </Sheet>
      <CompareDialog
        opened={autosave.state === 'conflict'}
        title={t('conflict.title')}
        busy={busy}
        sides={
          autosave.conflict && [
            { name: t('conflict.mine'), text: { title, lines: linesOf(editor?.getJSON() ?? post.body), at: autosave.conflict.seenAt, by: null }, action: { label: t('conflict.keepMine'), onClick: () => void autosave.resume(autosave.conflict?.version) } },
            {
              name: t('conflict.other'),
              text: autosave.conflict.current,
              action: {
                label: t('conflict.keepOther'),
                onClick: () => {
                  autosave.discard();
                  window.location.reload();
                },
              },
            },
          ]
        }
      />
    </div>
  );
};
