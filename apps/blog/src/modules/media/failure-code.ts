const field = (value: unknown, name: string) => (typeof value === 'object' && value !== null && name in value ? (value as Record<string, unknown>)[name] : undefined);

// What a log line may say about a failure: its name, and the HTTP status, the SQLSTATE or the network error's code, its own or its cause's
// (Drizzle and fetch keep the real error there). Never a message: those carry addresses, keys and query values
export const failureCode = (error: unknown) => {
  const cause = field(error, 'cause');
  const status = [field(error, 'status'), field(cause, 'status')].find((value) => typeof value === 'number');
  const code = [field(error, 'code'), field(cause, 'code')].find((value) => typeof value === 'string' && /^[A-Z0-9_]{5,40}$/.test(value));

  return [error instanceof Error ? error.name : 'unknown', status, code].filter((part) => part !== undefined).join(':');
};
