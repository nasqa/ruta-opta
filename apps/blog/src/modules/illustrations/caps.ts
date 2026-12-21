// Colombia has no daylight saving: a month is the calendar month in UTC-5, whatever the server's own zone
const bogotaOffsetMs = 5 * 3_600_000;

export const monthStart = (now: Date) => {
  const local = new Date(now.getTime() - bogotaOffsetMs);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + bogotaOffsetMs);
};

// Burst limit on requesting renders, per person, in action_limits (fixed windows)
export const burst = { limit: 4, windowMs: 10 * 60_000 };
export const burstKey = (userId: string) => `illustrations:request:${userId}`;
export const burstWindow = (now: Date) => new Date(Math.floor(now.getTime() / burst.windowMs) * burst.windowMs);

// A render that has been pending this long was killed with its function: it stops counting against the caps
export const abandonedAfterMs = 10 * 60_000;
// Serializes reservations, so two requests never both fit under a cap that has room for one
export const reserveLockKey = 7_200_712_002;
