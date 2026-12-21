// What the page and the island exchange: plain data, never a database row
export type SupportResult = { status: 'ok'; supported: boolean; count: number } | { status: 'unauthenticated' | 'tooFast' | 'unavailable' };

// The current reader's own state. `recent` says the session is only minutes old, which is what a return from the sign-in sheet looks like
export type MySupport = { signedIn: false } | { signedIn: true; supported: boolean; count: number; recent: boolean };
