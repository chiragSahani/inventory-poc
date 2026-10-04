// A stock movement was recorded. The ledger announces it here and whatever cares (the insight refresh)
// listens, so the model never has to know about it. With no listener, as in most tests, it does nothing.
type Listener = (sku: string) => void;

const listeners = new Set<Listener>();

export const onMovementRecorded = (fn: Listener): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const announceMovement = (sku: string): void => {
  for (const fn of listeners) fn(sku);
};
