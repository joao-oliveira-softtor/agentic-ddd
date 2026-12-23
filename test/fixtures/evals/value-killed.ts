import { conduct } from '../../../scripts/evals/value-campaign';
import {
  campaignSchedule,
  orderFrom,
} from '../../../scripts/evals/value-schedule';
import { fakeRun } from '../../helpers/value-campaign';

/** A driver that hangs in the first session of its second run, for a test that kills it. */
const seed = 'fe290beca10872ef2fb164d2aa4442de4566183ec51c56ff3cd603d930e54fdd';
const schedule = campaignSchedule(
  ['p1', 'p2'],
  orderFrom({ rule: 'draw', seed }),
);
await conduct({
  folder: process.argv[2]!,
  schedule,
  play: (slot, outDir, beforeSession) =>
    fakeRun(slot, outDir, beforeSession, {
      before: async () => {
        if (slot !== schedule[1]) return;
        console.log('in the middle');
        await Bun.sleep(60_000);
      },
    }),
  stopping: () => false,
  despiteWindow: false,
  say: () => {},
});
