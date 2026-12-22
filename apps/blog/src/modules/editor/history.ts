import type { JSONContent } from '@tiptap/core';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { type Actor, can } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import { authors, postRevisions, posts, users } from '@/shared/db/schema';
import { bylineOf, coverAltOf, currentText, failure, loadPost, ownerOf, sameVersion, storedBody, taxonomyFacts, usableCover, versionMatches } from './drafts';
import type { HistoryResult, StepResult, VersionResult } from './dto';
import { revisionColumns } from './revision-columns';
import { deriveSummary } from './summary';
import { keepValid } from './taxonomy';
import { linesOf } from './version-text';

// The versions of a post: what was kept while it was written, sent, published or refused by a conflict. Whoever may edit the post may read and restore them
const shown = 60;

const editable = async (actor: Actor, id: string) => {
  const row = await loadPost(id);

  return row && can(actor, 'post:edit', ownerOf(row)) ? row : null;
};

export const listRevisions = async (actor: Actor, id: string): Promise<HistoryResult> => {
  if (!(await editable(actor, id))) return failure('notFound');
  const rows = await db()
    .select({ id: postRevisions.id, kind: postRevisions.kind, at: postRevisions.createdAt, byline: authors.displayName, name: users.name })
    .from(postRevisions)
    .leftJoin(users, eq(users.id, postRevisions.createdById))
    .leftJoin(authors, eq(authors.userId, users.id))
    .where(eq(postRevisions.postId, id))
    .orderBy(desc(postRevisions.createdAt), desc(postRevisions.id))
    .limit(shown);

  return { status: 'ok', revisions: rows.map(({ byline, name, at, ...row }) => ({ ...row, at: at.toISOString(), by: byline ?? (name || null) })) };
};

const revisionOf = async (postId: string, revisionId: string) => {
  const [revision] = await db().select().from(postRevisions).where(and(eq(postRevisions.id, revisionId), eq(postRevisions.postId, postId))).limit(1);

  return revision ? { ...revision, body: revision.body as JSONContent } : null;
};

export const readRevision = async (actor: Actor, input: { id: string; revisionId: string }): Promise<VersionResult> => {
  const row = await editable(actor, input.id);
  const revision = row && (await revisionOf(row.id, input.revisionId));
  if (!row || !revision) return failure('notFound');

  return { status: 'ok', revision: { title: revision.title, lines: linesOf(revision.body), at: revision.createdAt.toISOString(), by: await bylineOf(revision.createdById) }, current: await currentText(row) };
};

// The draft becomes a version of itself. What it was goes to the history first, so a restore can be restored; nothing public changes. A picture withdrawn
// since is left out, and a label retired since is too
export const restoreRevision = async (actor: Actor, input: { id: string; version: string; revisionId: string }): Promise<StepResult> => {
  const row = await editable(actor, input.id);
  const revision = row && (await revisionOf(row.id, input.revisionId));
  if (!row || !revision) return failure('notFound');
  if (!sameVersion(row.updatedAt, input.version)) return failure('conflict');
  const body = await storedBody(actor, row.id, revision.body);
  if (!body.ok) return failure(body.error);
  const taxonomy = keepValid(revision.taxonomy, await taxonomyFacts(), actor);
  // A submitted or published revision holds the summary it went out with: when that is the one the text gives, the draft goes on deriving it
  const summary = revision.summary === deriveSummary(revision.body) ? '' : revision.summary;
  const [coverAlt, cover] = await Promise.all([coverAltOf(row), usableCover(revision)]);
  const now = new Date();
  const done = await db().transaction(async (tx) => {
    const [updated] = await tx
      .update(posts)
      .set({ title: revision.title, summary, format: revision.format, body: body.body, ...cover, draftTaxonomy: taxonomy, updatedAt: now })
      .where(and(eq(posts.id, row.id), versionMatches(input.version), isNull(posts.deletedAt)))
      .returning({ id: posts.id });
    if (!updated) return false;
    await tx.insert(postRevisions).values({ postId: row.id, kind: 'snapshot', createdById: actor.userId, ...revisionColumns(row, row.draftTaxonomy, coverAlt) });

    return true;
  });

  return done ? { status: 'ok', version: now.toISOString(), postStatus: row.status, slug: row.slug } : failure('conflict');
};
