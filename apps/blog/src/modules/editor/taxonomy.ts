import { limits } from './constants';

export type DraftTaxonomy = { authorIds: string[]; termIds: string[]; primaryTopicId: string | null };
export type TaxonomyFacts = { topicIds: ReadonlySet<string>; territoryIds: ReadonlySet<string>; authorIds: ReadonlySet<string> };

const unique = (ids: readonly string[]) => [...new Set(ids)];

// What a draft may hold: active authors and terms, no repeats, the first label as the primary one and, for a contributor, their own byline (without that,
// they could sign a post with someone else's name, or lock themselves out of it). It corrects and never refuses: a label retired by someone else while a
// person writes is not a reason to lose what they wrote
export const keepValid = (input: DraftTaxonomy, facts: TaxonomyFacts, actor: { role: string; authorId: string | null }): DraftTaxonomy => {
  const own = actor.role !== 'editor' && actor.role !== 'admin' && actor.authorId && facts.authorIds.has(actor.authorId) && !input.authorIds.includes(actor.authorId) ? [actor.authorId] : [];
  const authorIds = unique([...own, ...input.authorIds.filter((id) => facts.authorIds.has(id))]).slice(0, limits.authors);
  const wanted = unique([...(input.primaryTopicId ? [input.primaryTopicId] : []), ...input.termIds]);
  const termIds = wanted.filter((id) => facts.topicIds.has(id) || facts.territoryIds.has(id)).slice(0, limits.terms);

  return { authorIds, termIds, primaryTopicId: termIds.find((id) => facts.topicIds.has(id)) ?? null };
};
