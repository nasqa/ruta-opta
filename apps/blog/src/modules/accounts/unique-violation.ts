// Postgres says 23505 when a unique index or constraint refuses a row. Drizzle wraps the driver's error and keeps it as `cause`
export const isUniqueViolation = (error: unknown): boolean => {
  const code = (value: unknown) => (typeof value === 'object' && value !== null && 'code' in value ? value.code : undefined);

  return code(error) === '23505' || (typeof error === 'object' && error !== null && 'cause' in error && code(error.cause) === '23505');
};
