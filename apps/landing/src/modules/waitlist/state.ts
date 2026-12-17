export type WaitlistField = 'name' | 'email' | 'phone' | 'entity' | 'contact';

// What the one form collects. contact is the authorization to be contacted (required); newsletter is the optional second box. phone is digits
// with a leading + when the person typed one, entity is optional free text
export type WaitlistValues = { name: string; email: string; phone: string; entity: string; contact: boolean; newsletter: boolean };

// What happened to the newsletter box after the contact went through: none (not ticked), sent (the confirmation email is on its way) or
// failed (the team has the contact but the confirmation email did not go out)
export type NewsletterOutcome = 'none' | 'sent' | 'failed';

// What the form shows after each submit. Errors are codes: the form turns them into text from the messages
export type WaitlistState =
  | { status: 'idle' }
  | { status: 'invalid'; errors: Partial<Record<WaitlistField, true>>; values: WaitlistValues }
  | { status: 'unavailable'; values: WaitlistValues }
  | { status: 'sent'; name: string; newsletter: NewsletterOutcome };

export const initialWaitlistState: WaitlistState = { status: 'idle' };

export type ConfirmState = { status: 'idle' } | { status: 'blocked' | 'expired' | 'invalid' | 'unavailable' };

export const initialConfirmState: ConfirmState = { status: 'idle' };
