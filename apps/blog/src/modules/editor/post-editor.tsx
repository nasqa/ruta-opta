'use client';

import { Badge, Button, Drawer, Textarea, TextInput } from '@mantine/core';
import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useRef, useState } from 'react';
import { isAllowedLinkHref } from '@/shared/rich-text/uri';
import { savePost, submitPost, withdrawPost } from './actions';
import { plainBody } from './body-images';
import { type Details, DetailsPanel } from './details-panel';
import type { DeskPost, EditorError, StepResult, TaxonomyOptions, WithdrawResult } from './dto';
import { editorExtensions } from './editor-extensions';
import { EditorToolbar } from './editor-toolbar';
import { ImageWithdraw } from './image-withdraw';
import { limits } from './constants';
import styles from './post-editor.module.css';
import { PublishDialog } from './publish-dialog';
import { useAutosave } from './use-autosave';

export type InsertedImage = { mediaId: string; src: string; width: number; height: number; alt: string; people: boolean };
export type ImageDialogSlot = (props: { opened: boolean; onClose: () => void; onInserted: (image: InsertedImage) => void }) => ReactNode;

type Props = {
  post: DeskPost;
  options: TaxonomyOptions;
  // The image dialog belongs to the media module, which this one does not import: the route hands it in
  imageDialog: ImageDialogSlot;
  // Publishing has one more gate than this module knows (the illustrations' review), and modules do not import each other: the route hands in the
  // action, which is this module's publishPost (server.ts) with the gate
  publishAction: (input: unknown) => Promise<StepResult>;
  // Unpublishing and withdrawing an image also need the media module (the public copies of the pictures), so the route hands those in as well
  unpublishAction: (input: unknown) => Promise<StepResult>;
  withdrawImageAction: (input: unknown) => Promise<WithdrawResult>;
  // The illustrations panel, rendered by the route (another module's component): shown below the details when the person may use it
  illustrations?: ReactNode;
  // `live` has `slug-placeholder` where the post's slug goes: the slug is only known after the first publish, and addresses come from paths.ts
  links: { desk: string; preview: string; live: string };
};

type Draft = { id: string; title: string; summary: string; body: JSONContent; format: Details['format']; taxonomy: { authorIds: string[]; termIds: string[]; primaryTopicId: string | null } };

// The editor shows a picture through an address it is given for display; the stored body holds only the media id
const withSources = (node: JSONContent, images: DeskPost['images']): JSONContent =>
  node.type === 'image' && typeof node.attrs?.mediaId === 'string'
    ? { ...node, attrs: { ...node.attrs, src: images[node.attrs.mediaId]?.src ?? null } }
    : node.content
      ? { ...node, content: node.content.map((child) => withSources(child, images)) }
      : node;

// The module-level save function the autosave hook reads once
const saveDraft = (draft: Draft, version: string) => savePost({ ...draft, version });

const toDetails = (post: DeskPost, options: TaxonomyOptions): Details => {
  const topicIds = new Set(options.topics.map((topic) => topic.id));
  const territoryIds = new Set(options.territories.map((territory) => territory.id));
  const { taxonomy } = post;

  return {
    format: post.format,
    primaryTopicId: taxonomy.primaryTopicId,
    topicIds: taxonomy.termIds.filter((id) => topicIds.has(id) && id !== taxonomy.primaryTopicId),
    territoryIds: taxonomy.termIds.filter((id) => territoryIds.has(id)),
    authorIds: taxonomy.authorIds,
  };
};

export const PostEditor = ({ post, options, imageDialog, publishAction, unpublishAction, withdrawImageAction, illustrations, links }: Props) => {
  const t = useTranslations('Editor');
  const autosave = useAutosave<Draft>(saveDraft, post.version);
  const [title, setTitle] = useState(post.title);
  const [summary, setSummary] = useState(post.summary);
  const [details, setDetails] = useState(() => toDetails(post, options));
  const fields = useRef({ title: post.title, summary: post.summary, details });
  const [status, setStatus] = useState(post.status);
  const [slug, setSlug] = useState(post.slug);
  const [peopleImages, setPeopleImages] = useState(post.peopleImages);
  const [imageOpen, setImageOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [linkInvalid, setLinkInvalid] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<EditorError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [changedSincePublish, setChangedSincePublish] = useState(post.unpublishedChanges);

  const draftOf = (body: JSONContent): Draft => {
    const { title: nextTitle, summary: nextSummary, details: next } = fields.current;

    return {
      id: post.id,
      title: nextTitle,
      summary: nextSummary,
      body: plainBody(body),
      format: next.format,
      taxonomy: { authorIds: next.authorIds, termIds: [...new Set([...next.topicIds, ...next.territoryIds])], primaryTopicId: next.primaryTopicId },
    };
  };

  const editor = useEditor({
    extensions: editorExtensions(t('body.placeholder')),
    content: withSources(post.body, post.images),
    editable: post.can.edit,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: `${styles.prose} t-body-lg`, role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('body.label') },
      // An image pasted from elsewhere has no media id; the server would refuse it, so it never gets in
      transformPastedHTML: (html) => html.replace(/<img\b[^>]*>/gi, ''),
    },
    onUpdate: ({ editor: current }) => {
      setChangedSincePublish(true);
      autosave.schedule(draftOf(current.getJSON()));
    },
  });

  const edit = (patch: Partial<typeof fields.current>) => {
    fields.current = { ...fields.current, ...patch };
    setChangedSincePublish(true);
    autosave.schedule(draftOf(editor?.getJSON() ?? post.body));
  };
  const changeDetails = (patch: Partial<Details>) => {
    const next = { ...fields.current.details, ...patch };
    setDetails(next);
    edit({ details: next });
  };

  const insertImage = (image: InsertedImage) => {
    editor?.chain().focus().insertContent({ type: 'image', attrs: { mediaId: image.mediaId, src: image.src, alt: image.alt, width: image.width, height: image.height } }).run();
    if (image.people) setPeopleImages((count) => count + 1);
  };

  const applyLink = () => {
    if (!isAllowedLinkHref(linkValue.trim())) return setLinkInvalid(true);
    editor?.chain().focus().extendMarkRange('link').setLink({ href: linkValue.trim() }).run();
    setLinkOpen(false);
  };
  const openLink = () => {
    setLinkValue(String(editor?.getAttributes('link').href ?? ''));
    setLinkInvalid(false);
    setLinkOpen(true);
  };

  const errorText = (error: EditorError | null) => (error ? t(`errors.${error}`) : null);

  // Saves what is typed, then runs a step that changes the post's state; the step's own version becomes the one later saves start from
  const move = async (step: (input: { id: string; version: string }) => Promise<StepResult>, done?: (result: Extract<StepResult, { status: 'ok' }>) => void) => {
    setBusy(true);
    setProblem(null);
    setNotice(null);
    if (!(await autosave.flush())) {
      setBusy(false);
      return setProblem('unavailable');
    }
    const result = await step({ id: post.id, version: autosave.version() }).catch((): StepResult => ({ status: 'error', error: 'unavailable' }));
    setBusy(false);
    if (result.status === 'error') return setProblem(result.error);
    autosave.adopt(result.version);
    setStatus(result.postStatus);
    setSlug(result.slug);
    if (result.warning) setNotice(t('warnings.cleanup'));
    done?.(result);
  };

  const publish = async (peopleConfirmed: boolean) => {
    await move(
      (input) => publishAction({ ...input, peopleConfirmed }),
      () => {
        setPublishOpen(false);
        setChangedSincePublish(false);
      },
    );
  };

  const missing = autosave.missing ?? post.missing;
  const disabled = !post.can.edit || autosave.state === 'conflict';
  const live = status === 'published';
  const bylines = details.authorIds.flatMap((id) => options.authors.find((author) => author.id === id)?.name ?? []);
  const topic = options.topics.find((item) => item.id === details.primaryTopicId)?.name ?? null;
  const saveText = { saved: t('save.saved'), saving: t('save.saving'), unsaved: t('save.unsaved'), failed: t('save.failed'), conflict: t('save.conflict') }[autosave.state];
  const shownProblem = errorText(problem ?? (autosave.state === 'failed' || autosave.state === 'conflict' ? autosave.error : null));

  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <a className="t-body-md" href={links.desk}>
          {t('actions.back')}
        </a>
        <span className={styles.barEnd}>
          <Badge variant="light">{t(`status.${status}`)}</Badge>
          <span role="status" aria-live="polite" className="t-body-sm" data-testid="save-state" data-state={autosave.state} data-error={autosave.error ?? undefined}>
            {saveText}
          </span>
        </span>
      </div>
      <Textarea
        classNames={{ input: `${styles.titleInput} t-display-md` }}
        variant="unstyled"
        autosize
        minRows={1}
        aria-label={t('title.label')}
        placeholder={t('title.placeholder')}
        maxLength={limits.title}
        value={title}
        disabled={disabled}
        onChange={(event) => {
          const value = event.currentTarget.value.replace(/\n/g, ' ');
          setTitle(value);
          edit({ title: value });
        }}
      />
      <Textarea
        label={t('summary.label')}
        description={t('summary.description')}
        placeholder={t('summary.placeholder')}
        autosize
        minRows={2}
        maxLength={limits.summary}
        value={summary}
        disabled={disabled}
        onChange={(event) => {
          setSummary(event.currentTarget.value);
          edit({ summary: event.currentTarget.value });
        }}
      />
      <div className={styles.body}>
        <EditorContent editor={editor} />
      </div>
      {post.can.edit && editor && <EditorToolbar editor={editor} onLink={openLink} onImage={() => setImageOpen(true)} />}
      <DetailsPanel details={details} options={options} viewer={post.viewer} disabled={disabled} onChange={changeDetails} />
      {illustrations}
      {post.can.withdrawImage && (
        <ImageWithdraw
          images={post.withdrawable}
          postId={post.id}
          action={withdrawImageAction}
          settle={autosave.flush}
          // The server rewrote the draft (the picture is out of it, the version moved): the screen starts over from what is saved
          onWithdrawn={() => window.location.reload()}
        />
      )}
      {shownProblem && (
        <p role="alert" className={`${styles.alert} t-body-md`}>
          {shownProblem}
        </p>
      )}
      {notice && (
        <p role="status" className={`${styles.notice} t-body-md`}>
          {notice}
        </p>
      )}
      {missing.length > 0 && status !== 'published' && (
        <div className={styles.missing}>
          <p className="t-title">{t('missing.title')}</p>
          <ul>
            {missing.map((item) => (
              <li key={item}>{t(`missing.items.${item}`)}</li>
            ))}
          </ul>
        </div>
      )}
      {live && changedSincePublish && <p className="t-body-sm">{t('pending')}</p>}
      <div className={styles.actions}>
        <Button component="a" href={links.preview} variant="default" onClick={(event) => void autosave.flush().then((saved) => !saved && event.preventDefault())}>
          {t('actions.preview')}
        </Button>
        {post.can.submit && (
          <Button type="button" loading={busy} disabled={missing.length > 0} onClick={() => void move(submitPost, () => setNotice(t('submitted')))}>
            {t('actions.submit')}
          </Button>
        )}
        {post.can.withdraw && (
          <Button type="button" variant="default" loading={busy} onClick={() => void move(withdrawPost)}>
            {t('actions.withdraw')}
          </Button>
        )}
        {post.can.publish && (
          <Button type="button" disabled={missing.length > 0 || busy} onClick={() => setPublishOpen(true)}>
            {live ? t('actions.republish') : t('actions.publish')}
          </Button>
        )}
        {post.can.unpublish && live && (
          <Button type="button" variant="default" disabled={busy} onClick={() => setUnpublishOpen(true)}>
            {t('actions.unpublish')}
          </Button>
        )}
        {live && slug && (
          <Button component="a" href={links.live.replace('slug-placeholder', slug)} variant="default">
            {t('actions.viewLive')}
          </Button>
        )}
      </div>
      {imageDialog({ opened: imageOpen, onClose: () => setImageOpen(false), onInserted: insertImage })}
      <Drawer opened={linkOpen} onClose={() => setLinkOpen(false)} position="bottom" size="auto" radius="lg" title={t('link.title')}>
        <form
          className={styles.dialog}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
        >
          <TextInput label={t('link.label')} description={t('link.description')} value={linkValue} error={linkInvalid ? t('link.invalid') : undefined} onChange={(event) => setLinkValue(event.currentTarget.value)} data-autofocus />
          <div className={styles.row}>
            <Button type="submit">{t('link.apply')}</Button>
            <Button
              type="button"
              variant="default"
              onClick={() => {
                editor?.chain().focus().extendMarkRange('link').unsetLink().run();
                setLinkOpen(false);
              }}
            >
              {t('link.remove')}
            </Button>
            <Button type="button" variant="default" onClick={() => setLinkOpen(false)}>
              {t('link.cancel')}
            </Button>
          </div>
        </form>
      </Drawer>
      <PublishDialog
        opened={publishOpen}
        onClose={() => setPublishOpen(false)}
        postId={post.id}
        republish={live}
        everPublished={post.everPublished || live}
        bylines={bylines}
        topic={topic}
        askPeople={peopleImages > 0 || problem === 'people'}
        busy={busy}
        error={errorText(problem)}
        settled={autosave.flush}
        onConfirm={(peopleConfirmed) => void publish(peopleConfirmed)}
      />
      <Drawer opened={unpublishOpen} onClose={() => setUnpublishOpen(false)} position="bottom" size="auto" radius="lg" title={t('unpublishDialog.title')}>
        <div className={styles.dialog}>
          <p className="t-body-md">{t('unpublishDialog.text')}</p>
          <div className={styles.row}>
            <Button type="button" loading={busy} onClick={() => void move(unpublishAction, () => setUnpublishOpen(false))}>
              {t('unpublishDialog.confirm')}
            </Button>
            <Button type="button" variant="default" onClick={() => setUnpublishOpen(false)} disabled={busy}>
              {t('unpublishDialog.cancel')}
            </Button>
          </div>
        </div>
      </Drawer>
    </div>
  );
};
