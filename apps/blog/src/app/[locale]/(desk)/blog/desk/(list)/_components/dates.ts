export const spans = { second: 1000, minute: 60_000, hour: 3_600_000, day: 86_400_000 } as const;
// In relative words, or by its day, with the year or without it
export type Said = { unit: keyof typeof spans; ago: number } | { year: boolean };

// How a date is said beside others in a list: the minutes, the hours of today and "yesterday" while they are that near, then the day, and the year only when it is not
// this one. Days and years are the ones of the zone the app writes its dates in, never of the machine: the server's and the reader's may be on another day, and on 31
// December in another year. `dayOnly` is for a date that is a fact of the post and not how fresh it is
export const sayer = (now: Date, timeZone: string | undefined) => {
  const inZone = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const today = inZone.format(now);
  const yesterday = new Date(Date.parse(today) - spans.day).toISOString().slice(0, 10);

  return (at: Date, dayOnly = false): Said => {
    // A clock a little behind the other one is still "now"
    const past = Math.max(0, now.getTime() - at.getTime());
    const day = inZone.format(at);
    const byDay = { year: day.slice(0, 4) !== today.slice(0, 4) };
    if (dayOnly) return byDay;
    if (past < spans.minute) return { unit: 'second', ago: 0 };
    if (past < spans.hour) return { unit: 'minute', ago: Math.floor(past / spans.minute) };
    if (day === today) return { unit: 'hour', ago: Math.floor(past / spans.hour) };

    return day === yesterday ? { unit: 'day', ago: 1 } : byDay;
  };
};
