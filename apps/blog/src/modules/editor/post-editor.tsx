'use client';

import { Button, Drawer, Modal, Textarea } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { JSONContent } from '@tiptap/core';
import { type Editor, EditorContent, useEditor } from '@tiptap/react';
import { useFormatter, useTranslations } from 'next-intl';
import { type ChangeEvent, type DragEvent, type MouseEvent, type ReactNode, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { addLabel, savePost, submitPost, undoTrash, withdrawPost } from './actions';
import { clearFormatting, edgeNear, placeBlocks } from './blocks';
import { plainBody } from './body-images';
import { CompareDialog } from './compare-dialog';
import { limits } from './constants';
import dialog from './dialog.module.css';
import type { DeskPost, EditorCover, EditorError, StepResult, TaxonomyOptions, TermOption, TrashResult, WithdrawResult } from './dto';
import bar from './editor-bar.module.css';
import { editorExtensions } from './editor-extensions';
import { DeskToolbar } from './desk-toolbar';
import { DockedToolbar } from './format-menu';
import { HistorySection } from './history-section';
import { ImageWithdraw } from './image-withdraw';
import { type InsertKeys, InsertMenu } from './insert-menu';
import { LinkDialog } from './link-dialog';
import { LinkMenu } from './link-menu';
import { ownKeys } from './own-keys';
import { PhotoContext } from './photo-context';
import { type UploadPhoto, createPhotoStore } from './photo-store';
import styles from './post-editor.module.css';
import { type Details, PropertiesPanel } from './properties-panel';
import panel from './properties-panel.module.css';
import { type Blocker, PublishDialog } from './publish-dialog';
import { missingFor } from './readiness';
import { SheetCover } from './sheet-cover';
import { deriveSummary } from './summary';
import { useAutosave } from './use-autosave';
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
  // `live` has `slug-placeholder` where the post's slug goes: it is only known after the first publish, and addresses come from paths.ts
  links: { desk: string; trashed: string; self: string; preview: string; live: string; signIn: string };
};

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
const sameName = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0;

export const PostEditor = ({ post: initial, options, uploadPhoto, accept, publishAction, unpublishAction, withdrawImageAction, trashAction, illustrations, links }: Props) => {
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
  const wide = useMediaQuery('(min-width: 62em)');
  // A phone: its own toolbar over the keyboard
  const compact = useMediaQuery('(max-width: 48em)');
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const [open, setOpen] = useState<'link' | 'submit' | 'publish' | 'unpublish' | 'trash' | null>(null);
  const [blockers, setBlockers] = useState<Blocker[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<EditorError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const picking = useRef<'cover' | 'body'>('body');
  const insertKeys = useRef<InsertKeys>(null);
  const titleInput = useRef<HTMLTextAreaElement>(null);
  const [extensions] = useState(() => editorExtensions(t('body.placeholder')));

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

  const pressKey = ownKeys({
    link: () => setOpen('link'),
    clear: () => editor && clearFormatting(editor),
    indent: () => editor?.chain().sinkListItem('listItem').run(),
    outdent: () => editor?.chain().liftListItem('listItem').run(),
    toolbar: () => document.querySelector<HTMLElement>('[role="toolbar"] [data-tool][tabindex="0"]')?.focus(),
  });

  const editor: Editor | null = useEditor({
    extensions,
    content: post.body,
    editable: post.can.edit,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { id: 'post-body', class: `${styles.prose} t-body-lg`, role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('body.label') },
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
      // A picture of another page cannot come with its text: it is left out, and the person is told, never in silence
      transformPastedHTML: (html) => {
        let lost = 0;
        const kept = html.replace(/<img\b[^>]*>/gi, (tag) => {
          const own = /\sdata-media-id="[0-9a-f-]{36}"/i.test(tag) || photos.get(/\ssrc="(blob:[^"]*)"/i.exec(tag)?.[1] ?? '') !== undefined;
          if (!own) lost += 1;

          return own ? tag : '';
        });
        if (lost > 0) setNotice(t('pastedPhotos', { count: lost }));

        return kept;
      },
    },
    onUpdate: ({ editor: current }) => {
      const body = current.getJSON();
      setDerived(deriveSummary(body));
      touch(body);
    },
  });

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
    void done.then((image) => image && awaited.current === name && setCover({ mediaId: image.mediaId, src: name, alt: '' }));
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
    if (item === 'authors') setPropertiesOpen(true);
    // After the dialog has let go of the focus
    setTimeout(() => {
      const empty = (selector: string) => [...document.querySelectorAll<HTMLInputElement>(selector)].find((input) => !input.value.trim());
      if (item === 'title') titleInput.current?.focus();
      if (item === 'body') editor?.commands.focus('end');
      if (item === 'alt') empty('[data-photo-alt]')?.focus();
      if (item === 'coverAlt') empty('[data-cover-alt]')?.focus();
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
  const follow = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    event.preventDefault();
    void autosave.flush().then((saved) => saved && window.location.assign(href));
  };

  const live = status === 'published';
  const frozen = !post.can.edit || autosave.state === 'conflict' || autosave.state === 'trashed';
  const liveLink = live && slug ? links.live.replace('slug-placeholder', slug) : null;
  // The one thing to do next: nothing but reading it when what is live is what is here
  const primary = live && (!changed || !post.can.publish) ? 'view' : post.can.publish ? 'publish' : 'submit';
  const primaryLabel = { publish: live ? t('actions.republish') : t('actions.publish'), submit: status === 'in_review' ? t('actions.submitAgain') : t('actions.submit'), view: t('actions.viewLive') }[primary];

  const tools = useMemo(
    () => ({ store: photos, sourceOf: (mediaId: string) => post.images[mediaId]?.src, coverId: cover?.mediaId ?? null, setCover }),
    // setCover only touches refs and setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [photos, post, cover?.mediaId, editor],
  );

  const bylines = details.authorIds.flatMap((id) => options.authors.find((author) => author.id === id)?.name ?? []);
  const shownProblem = problem ?? (autosave.state === 'failed' ? autosave.error : null);
  const properties = (
    <PropertiesPanel
      details={details}
      labels={labels}
      options={options}
      viewer={post.viewer}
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
    >
      {started && (
        <HistorySection postId={post.id} settle={async () => ((await autosave.flush()) ? autosave.version() : null)} onRestored={() => window.location.reload()} />
      )}
      {illustrations}
      {post.can.withdrawImage && (
        // The server rewrites the draft (the picture is out of it, the version moved): the screen starts over from what is saved
        <ImageWithdraw images={post.withdrawable} postId={post.id} action={withdrawImageAction} settle={autosave.flush} onWithdrawn={() => window.location.reload()} />
      )}
      {started && (
        <div className={panel.section}>
          {!wide && (
            <Button component="a" size="sm" href={links.preview} variant="default" onClick={(event: MouseEvent<HTMLAnchorElement>) => follow(event, links.preview)}>
              {t('actions.preview')}
            </Button>
          )}
          {status === 'in_review' && post.can.submit && (
            <Button type="button" size="sm" variant="default" loading={busy} onClick={() => void move(withdrawPost)}>
              {t('actions.withdraw')}
            </Button>
          )}
          {live && post.can.publish && (
            <Button type="button" size="sm" variant="default" onClick={() => setOpen('unpublish')}>
              {t('actions.unpublish')}
            </Button>
          )}
          {(live ? post.can.publish : post.can.trash) && (
            <Button type="button" size="sm" variant="default" onClick={() => (live ? setOpen('trash') : void trash())}>
              {t('actions.trash')}
            </Button>
          )}
        </div>
      )}
    </PropertiesPanel>
  );

  return (
    <div
      className={styles.page}
      data-properties={(wide && propertiesOpen) || undefined}
      // A photo let go beside the sheet must not make the browser leave the page and open it
      onDragOver={(event) => isFileDrag(event) && event.preventDefault()}
      onDrop={(event) => {
        if (event.defaultPrevented || !isFileDrag(event)) return;
        event.preventDefault();
        if (!frozen) insertPhotos(imagesOf(event.dataTransfer.files), editor?.state.doc.content.size);
      }}
    >
      <header className={bar.bar}>
        <a className={`${bar.back} t-label`} href={links.desk} onClick={(event) => follow(event, links.desk)}>
          {t('actions.back')}
        </a>
        <span className={`${bar.status} t-body-sm`} data-status={status}>
          {t(`status.${status}`)}
        </span>
        <span role="status" aria-live="polite" className={`${bar.save} t-body-sm`} data-testid="save-state" data-state={autosave.state} data-error={autosave.error ?? undefined}>
          {started && t(`save.${autosave.state}`)}
        </span>
        <span className={bar.end}>
          <Button type="button" variant="subtle" aria-expanded={propertiesOpen} onClick={() => setPropertiesOpen((before) => !before)}>
            {t('actions.properties')}
          </Button>
          <Button component="a" href={links.preview} variant="subtle" className={styles.preview} data-disabled={!started || undefined} aria-disabled={!started || undefined} onClick={(event) => (started ? follow(event, links.preview) : event.preventDefault())}>
            {t('actions.preview')}
          </Button>
          {primary === 'view' ? (
            liveLink && (
              <Button component="a" href={liveLink} data-testid="primary">
                {primaryLabel}
              </Button>
            )
          ) : (
            <Button type="button" loading={busy} disabled={frozen || (primary === 'submit' && status === 'in_review' && !changed)} onClick={() => (primary === 'publish' ? askPublish() : submit())} data-testid="primary">
              {primaryLabel}
            </Button>
          )}
        </span>
      </header>

      {!compact && post.can.edit && editor && (
        <div className={styles.tools}>
          <DeskToolbar editor={editor} onLink={() => setOpen('link')} onPhoto={() => pick('body')} />
        </div>
      )}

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
        {shownProblem && open !== 'publish' && (
          <p role="alert" className={`${styles.alert} t-body-md`}>
            {t(`errors.${shownProblem}`)}
          </p>
        )}
        {post.note && status === 'draft' && (
          <aside className={`${styles.note} t-body-md`} aria-label={t('returned')}>
            <p className="t-title">{t('returned')}</p>
            <p>{post.note}</p>
          </aside>
        )}
        {(notice || autosave.droppedImages > 0) && (
          <p role="status" className={`${styles.note} t-body-md`}>
            {notice ?? t('droppedPhotos', { count: autosave.droppedImages })}
          </p>
        )}

        <SheetCover cover={cover} pending={pendingCover} store={photos} disabled={frozen} onPick={() => pick('cover')} onDrop={uploadCover} onAlt={(alt) => cover && setCover({ ...cover, alt })} onRemove={() => (pendingCover ? setPendingCover(null) : setCover(null))} />
        <button type="button" className={`${styles.label} t-overline`} onClick={() => setPropertiesOpen(true)}>
          {details.labels[0]?.name ?? t('addLabel')}
        </button>
        <Textarea
          ref={titleInput}
          classNames={{ input: `${styles.title} t-display-lg` }}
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
          <div className={styles.body}>
            <EditorContent editor={editor} />
            {post.can.edit && editor && (
              <>
                <LinkMenu editor={editor} onEdit={() => setOpen('link')} />
                <InsertMenu editor={editor} onPhoto={() => pick('body')} keys={insertKeys} />
              </>
            )}
          </div>
        </PhotoContext>
        {compact && post.can.edit && editor && <DockedToolbar editor={editor} onLink={() => setOpen('link')} onPhoto={() => pick('body')} />}
        <input ref={picker} type="file" accept={accept} multiple hidden onChange={picked} data-testid="photo-file" />
      </main>

      {wide ? (
        propertiesOpen && (
          <aside className={styles.properties} aria-label={t('actions.properties')}>
            {properties}
          </aside>
        )
      ) : (
        <Drawer opened={propertiesOpen} onClose={() => setPropertiesOpen(false)} position="right" title={t('actions.properties')}>
          {properties}
        </Drawer>
      )}

      {editor && <LinkDialog editor={editor} opened={open === 'link'} onClose={() => setOpen(null)} />}
      <PublishDialog
        opened={open === 'submit' || open === 'publish'}
        onClose={() => {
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
        onConfirm={() => void move(publishAction, () => setChanged(false))}
      />
      <Modal opened={open === 'unpublish' || open === 'trash'} onClose={() => setOpen(null)} title={t(open === 'trash' ? 'trashDialog.title' : 'unpublishDialog.title')} centered>
        <div className={dialog.body}>
          <p className="t-body-md">{t(open === 'trash' ? 'trashDialog.text' : 'unpublishDialog.text')}</p>
          <div className={dialog.row}>
            <Button type="button" loading={busy} onClick={() => void (open === 'trash' ? trash() : move(unpublishAction))}>
              {t(open === 'trash' ? 'trashDialog.confirm' : 'unpublishDialog.confirm')}
            </Button>
          </div>
        </div>
      </Modal>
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
