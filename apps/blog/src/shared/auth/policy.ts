// Who may do what. Pure: no session, no database, no environment, so every workstream calls it from its own actions and queries and the unit
// tests run it as it is. The rule is checked where the data is touched (a server action, a query), never in proxy.ts.
export const roles = ['reader', 'contributor', 'editor', 'admin'] as const;
export type Role = (typeof roles)[number];

// userId is users.id; authorId is the actor's authors.id, or null for someone with no byline yet (a reader, or an invite not accepted)
export type Actor = { userId: string; role: Role; authorId: string | null };

// A post's creator and its byline: authorIds are authors.id (draft_taxonomy.authorIds for a draft, post_authors for a published post)
export type PostOwnership = { createdById: string | null; authorIds: readonly string[] };

type Rules = {
  'post:create': undefined;
  'post:edit': PostOwnership;
  'post:submit': PostOwnership;
  'post:publish': undefined;
  'post:unpublish': undefined;
  'post:trash': PostOwnership & { published: boolean };
  'label:create': undefined;
  'taxonomy:manage': undefined;
  'team:view': undefined;
  'invite:create': { role: Role };
  'invite:revoke': { role: Role };
  'member:manage': undefined;
  react: undefined;
};
export type Action = keyof Rules;
export type Resource<A extends Action> = Rules[A] extends undefined ? [] : [resource: Rules[A]];

const rank = (role: Role) => roles.indexOf(role);
const atLeast = (actor: Actor, role: Role) => rank(actor.role) >= rank(role);
const owns = (actor: Actor, post: PostOwnership) => post.createdById === actor.userId || (actor.authorId !== null && post.authorIds.includes(actor.authorId));

// Editors invite contributors; admins invite any publisher role. A reader is never invited (the invites table refuses it)
const invitable = (actor: Actor, role: Role) => (actor.role === 'admin' ? role !== 'reader' : actor.role === 'editor' && role === 'contributor');

const rules: { [A in Action]: (actor: Actor, resource: Rules[A]) => boolean } = {
  'post:create': (actor) => atLeast(actor, 'contributor'),
  // A contributor works only on the posts they created or co-author; editors and admins edit and submit any post (they review and correct them)
  'post:edit': (actor, post) => atLeast(actor, 'editor') || (atLeast(actor, 'contributor') && owns(actor, post)),
  'post:submit': (actor, post) => atLeast(actor, 'editor') || (atLeast(actor, 'contributor') && owns(actor, post)),
  'post:publish': (actor) => atLeast(actor, 'editor'),
  'post:unpublish': (actor) => atLeast(actor, 'editor'),
  // Out of sight for 30 days, not gone: whoever started the post, or an editor. A post that readers can see leaves only by an editor's hand
  'post:trash': (actor, post) => atLeast(actor, 'editor') || (!post.published && atLeast(actor, 'contributor') && post.createdById === actor.userId),
  // A label is made by typing it, by anyone who writes
  'label:create': (actor) => atLeast(actor, 'contributor'),
  'taxonomy:manage': (actor) => atLeast(actor, 'editor'),
  'team:view': (actor) => atLeast(actor, 'editor'),
  'invite:create': (actor, { role }) => invitable(actor, role),
  'invite:revoke': (actor, { role }) => invitable(actor, role),
  // Changing a colleague's role, or taking them off the team
  'member:manage': (actor) => atLeast(actor, 'admin'),
  // Any signed-in person, a plain reader included
  react: () => true,
};

export const can = <A extends Action>(actor: Actor | null, action: A, ...[resource]: Resource<A>): boolean =>
  actor !== null && (rules[action] as (actor: Actor, resource?: Rules[A]) => boolean)(actor, resource);
