// Attributes the route hands down for the links it measures; what they mean is the route's business
export type Tracking = { className?: string; [key: `data-${string}`]: string | undefined };

// A slot's attributes, with its class added to the link's own
export const tagged = (slot: Tracking, className?: string) => ({ ...slot, className: [className, slot.className].filter(Boolean).join(' ') || undefined });
