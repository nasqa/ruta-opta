import { limits } from './constants';

export type DraftTaxonomy = { authorIds: string[]; termIds: string[]; primaryTopicId: string | null };
export type TaxonomyFacts = { topicIds: ReadonlySet<string>; territoryIds: ReadonlySet<string>; authorIds: ReadonlySet<string> };
export type TaxonomyProblem = 'authors' | 'terms' | 'primary' | 'byline';

const unique = (ids: readonly string[]) => [...new Set(ids)];

// What a draft may hold: only active authors and terms that exist, no repeats, the primary topic among the terms, and, for a contributor, their
// own byline (without that, a contributor could sign a post with someone else's name, or lock themselves out of editing it)
export const checkTaxonomy = (
  input: DraftTaxonomy,
  facts: TaxonomyFacts,
  actor: { role: string; authorId: string | null },
): { ok: true; taxonomy: DraftTaxonomy } | { ok: false; problem: TaxonomyProblem } => {
  const authorIds = unique(input.authorIds);
  const termIds = unique([...input.termIds, ...(input.primaryTopicId ? [input.primaryTopicId] : [])]);
  if (authorIds.length > limits.authors || !authorIds.every((id) => facts.authorIds.has(id))) return { ok: false, problem: 'authors' };
  if (termIds.length > limits.terms || !termIds.every((id) => facts.topicIds.has(id) || facts.territoryIds.has(id))) return { ok: false, problem: 'terms' };
  if (input.primaryTopicId && !facts.topicIds.has(input.primaryTopicId)) return { ok: false, problem: 'primary' };
  const editorial = actor.role === 'editor' || actor.role === 'admin';
  if (!editorial && actor.authorId && !authorIds.includes(actor.authorId)) return { ok: false, problem: 'byline' };

  return { ok: true, taxonomy: { authorIds, termIds, primaryTopicId: input.primaryTopicId } };
};
