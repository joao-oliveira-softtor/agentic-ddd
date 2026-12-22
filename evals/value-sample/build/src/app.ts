import type { CreateApp } from './contract';

export const createApp: CreateApp = () => {
  const inside = new Map<string, number>();
  return {
    enter({ plate, at }) {
      if (inside.has(plate)) return { ok: false, error: 'ALREADY_INSIDE' };
      if (inside.size >= 2) return { ok: false, error: 'FULL' };
      inside.set(plate, at);
      return { ok: true };
    },
    leave({ plate, at }) {
      const since = inside.get(plate);
      if (since === undefined) return { ok: false, error: 'NOT_INSIDE' };
      inside.delete(plate);
      return { ok: true, value: { fee: Math.ceil((at - since) / 60) * 5 } };
    },
  };
};
