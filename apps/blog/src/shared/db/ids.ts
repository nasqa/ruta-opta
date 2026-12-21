import { v7 } from 'uuid';

// Every row is keyed by an internal UUIDv7: time-ordered for index locality, never a provider's id
export const newId = () => v7();
