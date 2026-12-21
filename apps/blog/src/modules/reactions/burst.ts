// The burst limit on writes, per signed-in person: a fixed window counted in action_limits (key reactions:<user id>, never an address).
// Plain data so the e2e can read it; the counting is in store.ts
export const burst = { windowSeconds: 60, max: 12 } as const;
