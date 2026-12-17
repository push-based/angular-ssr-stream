import type { RangerNote } from '../trails';
import type { RangerLog } from './ranger-log';

/** Stands for a database that only the server reaches. */
const notes: RangerNote[] = [
  { trail: '1', on: '12 May', text: 'The bridge at the saddle is repaired.' },
  { trail: '3', on: '3 May', text: 'Crampons needed above 2 000 m.' },
];

/**
 * The log, as the server reads it. Only `app.config.server.ts` imports this
 * file, so nothing of it is in the browser's bundle.
 */
export const rangerLog: RangerLog = {
  latest: async (trail) => {
    // It takes a moment, as a real one does.
    await new Promise((resolve) => setTimeout(resolve, 300));
    return notes.find((note) => note.trail === trail) ?? null;
  },
};
