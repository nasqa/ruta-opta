import type { routing } from '@/i18n/routing';

// The one list of what the site measures. It knows no vendor: how an event reaches the analytics tool belongs to the adapter.
// A goal name is a contract with the tool's dashboard, where its history lives: never rename one. Move a removed event to retiredGoals

// No event without a question it answers and a decision that answer informs
export const questions = {
  channel: { ask: 'Which channel deserves the effort: WhatsApp groups, Instagram, QR codes or e-mail?', action: 'Where the next links, QR codes and hours go' },
  instagram: { ask: 'What does Instagram contribute to sign-ups and confirmations?', action: 'Whether Instagram keeps its weekly time' },
  'ally-route': { ask: 'Which ally route or contact link turns clicks into real messages?', action: 'Which invitation or pre-written message to rewrite or push' },
  funnel: { ask: 'Where does the funnel leak: visit, call to action, sign-up, confirmation?', action: 'Which step of the page or the sign-up to fix first' },
  blog: { ask: 'Do visitors go on to the blog, and from which link: the header, the phone menu or the footer?', action: 'Which of those links keeps its place' },
} as const;

// One route per way of connecting with Ruta Opta: fund or sponsor, volunteer or take part, partner. The WhatsApp message and the email
// subject arrive already written for that route, so a lead reaches the inbox qualified without the site collecting anything from it
export const allyRoutes = ['fund', 'join', 'partner'] as const;
export type AllyRoute = (typeof allyRoutes)[number];

// Intent and channel stay comparable when a redesign moves things around; only the placements change
type EventDefinition = {
  goal: string;
  intent: 'follow' | 'ally' | 'contact' | 'social' | 'read';
  placement: 'hero' | 'tourism' | 'infancia' | 'ally-routes' | 'floating' | 'header' | 'menu' | 'footer' | 'signup-form';
  channel: 'page' | 'whatsapp' | 'email' | 'instagram' | 'form' | 'blog';
  allyRoute?: AllyRoute;
  answers: readonly (keyof typeof questions)[];
};

export const events = {
  'hero-follow': { goal: 'Hero Follow', intent: 'follow', placement: 'hero', channel: 'page', answers: ['funnel', 'channel', 'instagram'] },
  'hero-ally': { goal: 'Hero Ally', intent: 'ally', placement: 'hero', channel: 'page', answers: ['funnel'] },
  'tourism-follow': { goal: 'Tourism Follow', intent: 'follow', placement: 'tourism', channel: 'page', answers: ['funnel', 'channel', 'instagram'] },
  'infancia-whatsapp': { goal: 'Infancia WhatsApp', intent: 'contact', placement: 'infancia', channel: 'whatsapp', answers: ['ally-route'] },
  'infancia-email': { goal: 'Infancia Email', intent: 'contact', placement: 'infancia', channel: 'email', answers: ['ally-route'] },
  'ally-fund-whatsapp': { goal: 'Ally Fund WhatsApp', intent: 'ally', placement: 'ally-routes', channel: 'whatsapp', allyRoute: 'fund', answers: ['ally-route'] },
  'ally-fund-email': { goal: 'Ally Fund Email', intent: 'ally', placement: 'ally-routes', channel: 'email', allyRoute: 'fund', answers: ['ally-route'] },
  'ally-join-whatsapp': { goal: 'Ally Join WhatsApp', intent: 'ally', placement: 'ally-routes', channel: 'whatsapp', allyRoute: 'join', answers: ['ally-route'] },
  'ally-join-email': { goal: 'Ally Join Email', intent: 'ally', placement: 'ally-routes', channel: 'email', allyRoute: 'join', answers: ['ally-route'] },
  'ally-partner-whatsapp': { goal: 'Ally Partner WhatsApp', intent: 'ally', placement: 'ally-routes', channel: 'whatsapp', allyRoute: 'partner', answers: ['ally-route'] },
  'ally-partner-email': { goal: 'Ally Partner Email', intent: 'ally', placement: 'ally-routes', channel: 'email', allyRoute: 'partner', answers: ['ally-route'] },
  'floating-whatsapp': { goal: 'WhatsApp Floating', intent: 'contact', placement: 'floating', channel: 'whatsapp', answers: ['ally-route'] },
  'footer-whatsapp': { goal: 'Footer WhatsApp', intent: 'contact', placement: 'footer', channel: 'whatsapp', answers: ['ally-route'] },
  'footer-email': { goal: 'Footer Email', intent: 'contact', placement: 'footer', channel: 'email', answers: ['ally-route'] },
  'footer-instagram': { goal: 'Footer Instagram', intent: 'social', placement: 'footer', channel: 'instagram', answers: ['instagram'] },
  // The blog is another app: its three links are three events, because the header's and the phone menu's sit on the same page
  'header-blog': { goal: 'Header Blog', intent: 'read', placement: 'header', channel: 'blog', answers: ['blog'] },
  'menu-blog': { goal: 'Menu Blog', intent: 'read', placement: 'menu', channel: 'blog', answers: ['blog'] },
  'footer-blog': { goal: 'Footer Blog', intent: 'read', placement: 'footer', channel: 'blog', answers: ['blog'] },
  // Counts attempts, refused ones included (the form validates after submitting). The mailing list is the truth for sign-ups
  'signup-submit': { goal: 'Signup Submit', intent: 'follow', placement: 'signup-form', channel: 'form', answers: ['funnel', 'channel', 'instagram'] },
} as const satisfies Record<string, EventDefinition>;

export type EventId = keyof typeof events;

// Events a redesign removed. Their names are never reused, so each keeps one meaning in the dashboard's history
const sixRoutes = 'the six ally routes became three (fund, join, partner)';
const differentCase = 'the "different case" block was removed: the three route buttons remain';
export const retiredGoals: readonly { goal: string; retiredOn: string; reason: string }[] = [
  { goal: 'Ally Train WhatsApp', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Train Email', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Link WhatsApp', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Link Email', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Validate WhatsApp', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Validate Email', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Drive WhatsApp', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Drive Email', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Accompany WhatsApp', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Accompany Email', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Share WhatsApp', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Share Email', retiredOn: '2026-12-17', reason: sixRoutes },
  { goal: 'Ally Other WhatsApp', retiredOn: '2026-12-17', reason: differentCase },
  { goal: 'Ally Other Email', retiredOn: '2026-12-17', reason: differentCase },
  { goal: 'Copy Email', retiredOn: '2026-12-17', reason: differentCase },
];

// Funnel steps counted as pageview goals: opened the e-mail link, confirmed, left the list
export const pageGoalRoutes = ['/confirm', '/confirmed', '/unsubscribed'] as const satisfies readonly (keyof (typeof routing)['pathnames'])[];
