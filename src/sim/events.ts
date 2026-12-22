import type { EventKind, GameEvent, SectorId, Signal, World } from './types';

const KEEP = 60;

export function report(w: World, signals: Signal[], kind: EventKind, text: string, sector?: SectorId): void {
  const event: GameEvent = { id: w.nextId++, tick: w.tick, kind, text, ...(sector ? { sector } : {}) };
  w.events.push(event);
  if (w.events.length > KEEP) w.events.splice(0, w.events.length - KEEP);
  signals.push({ type: 'event', event });
}
