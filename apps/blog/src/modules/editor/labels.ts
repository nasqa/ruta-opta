import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { contentLocale as locale } from '@/i18n/routing';
import { type Actor, can } from '@/shared/auth/policy';
import { db } from '@/shared/db/client';
import type { Transaction } from '@/shared/db/client';
import { actionLimits, auditEvents, slugHistory, termTranslations, terms } from '@/shared/db/schema';
import { slugify } from '@/shared/slug';
import { limits } from './constants';
import { failure } from './drafts';
import type { LabelName, LabelResult, NameResult, TermOption } from './dto';

const perHour = 40;
const hour = 3_600_000;

export const labelName = z.string().transform((value) => value.replace(/\s+/g, ' ').trim()).pipe(z.string().min(2).max(limits.label).regex(/[\p{L}\p{N}]/u));

const allowed = async (userId: string) => {
  const [row] = await db()
    .insert(actionLimits)
    .values({ key: `label:${userId}`, windowStart: new Date(Math.floor(Date.now() / hour) * hour), count: 1 })
    .onConflictDoUpdate({ target: [actionLimits.key, actionLimits.windowStart], set: { count: sql`${actionLimits.count} + 1` } })
    .returning({ count: actionLimits.count });

  return (row?.count ?? Number.POSITIVE_INFINITY) <= perHour;
};

const active = async (tx: Transaction, ids: string[]): Promise<TermOption | null> => {
  if (ids.length === 0) return null;
  const [term] = await tx
    .select({ id: terms.id, name: termTranslations.name })
    .from(terms)
    .innerJoin(termTranslations, and(eq(termTranslations.termId, terms.id), eq(termTranslations.locale, locale)))
    .where(and(inArray(terms.id, ids), eq(terms.kind, 'topic'), eq(terms.status, 'active')))
    .limit(1);

  return term ?? null;
};

// A label is a topic made by typing its name. The address a name gives says whether it exists already ("Educación" and "educacion" are one label); an old
// address leads to the label that has it now. Only an address nobody ever had, in any language, is used for a new one:
// an English page finds a label with no English name by its Spanish address
export const createLabel = async (actor: Actor, name: string): Promise<LabelResult> => {
  if (!can(actor, 'label:create')) return failure('forbidden');
  const base = slugify(name, 60);
  if (!base) return failure('invalid');
  if (!(await allowed(actor.userId))) return failure('limit');

  const make = () =>
    db().transaction(async (tx): Promise<TermOption> => {
      const candidates = [base, ...Array.from({ length: 19 }, (_, index) => `${base}-${index + 2}`)];
      const history = await tx.select({ id: slugHistory.entityId, locale: slugHistory.locale, slug: slugHistory.slug }).from(slugHistory).where(and(eq(slugHistory.entityType, 'topic'), inArray(slugHistory.slug, candidates)));
      const known = await active(tx, history.filter((row) => row.slug === base && row.locale === locale).map((row) => row.id));
      if (known) return known;
      const slug = candidates.find((candidate) => !history.some((row) => row.slug === candidate));
      if (!slug) throw new Error('no free address for a label');
      const [term] = await tx.insert(terms).values({ kind: 'topic' }).returning({ id: terms.id });
      if (!term) throw new Error('no label');
      await tx.insert(termTranslations).values({ termId: term.id, locale, name, slug });
      await tx.insert(slugHistory).values({ entityType: 'topic', entityId: term.id, locale, slug });
      await tx.insert(auditEvents).values({ actorUserId: actor.userId, action: 'term.created', entityType: 'term', entityId: term.id });

      return { id: term.id, name };
    });

  // Two people typing the same label at once: the second try finds the first one's
  return { status: 'ok', label: await make().catch(() => make()) };
};

const english = 'en';
const inEnglish = alias(termTranslations, 'in_english');

// The labels in use by their name, with the English one of those that have it
export const selectLabelNames = async (actor: Actor): Promise<LabelName[] | null> => {
  if (!can(actor, 'taxonomy:manage')) return null;

  return db()
    .select({ id: terms.id, name: termTranslations.name, english: sql<string>`coalesce(${inEnglish.name}, '')` })
    .from(terms)
    .innerJoin(termTranslations, and(eq(termTranslations.termId, terms.id), eq(termTranslations.locale, locale)))
    .leftJoin(inEnglish, and(eq(inEnglish.termId, terms.id), eq(inEnglish.locale, english)))
    .where(and(eq(terms.kind, 'topic'), eq(terms.status, 'active')))
    .orderBy(asc(termTranslations.name));
};

// The name and the address a label has on the English pages. Without one they show the Spanish name, which is what an empty name goes back to. The addresses it had stay
// in slug_history, so they lead to the one it has now; one that another label has or had, in either language, is not given
export const nameInEnglish = async (actor: Actor, id: string, name: string): Promise<NameResult> => {
  if (!can(actor, 'taxonomy:manage')) return failure('forbidden');
  const slug = slugify(name, 60);
  if (name && !slug) return failure('invalid');

  return db().transaction(async (tx): Promise<NameResult> => {
    const [term] = await tx.select({ id: terms.id }).from(terms).where(and(eq(terms.id, id), eq(terms.kind, 'topic'), eq(terms.status, 'active'))).for('update');
    if (!term) return failure('notFound');
    const own = and(eq(termTranslations.termId, id), eq(termTranslations.locale, english));
    const [now] = await tx.select({ name: termTranslations.name }).from(termTranslations).where(own);
    if ((now?.name ?? '') === name) return { status: 'ok', name };

    if (name) {
      const address = and(eq(slugHistory.entityType, 'topic'), eq(slugHistory.slug, slug));
      const [taken] = await tx.select({ id: slugHistory.entityId }).from(slugHistory).where(and(address, ne(slugHistory.entityId, id))).limit(1);
      if (taken) return { status: 'error', error: 'taken' };
      const [had] = await tx.select({ id: slugHistory.entityId }).from(slugHistory).where(and(address, eq(slugHistory.locale, english)));
      if (!had) await tx.insert(slugHistory).values({ entityType: 'topic', entityId: id, locale: english, slug });
      await tx.insert(termTranslations).values({ termId: id, locale: english, name, slug }).onConflictDoUpdate({ target: [termTranslations.termId, termTranslations.locale], set: { name, slug } });
    } else await tx.delete(termTranslations).where(own);
    await tx.insert(auditEvents).values({ actorUserId: actor.userId, action: 'term.translated', entityType: 'term', entityId: id });

    return { status: 'ok', name };
  });
};
