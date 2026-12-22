import { readFileSync, writeSync } from 'node:fs';
import type { Request } from './value-judge';
import { reply } from './value-reply';

/**
 * The driver of the value judge (#361). Usage: bun value-driver.ts <src/app.ts> <requests.json>, with
 * the answers on fd 3. It runs in the closed area, in the same process as the submitted code, so it
 * holds nothing worth stealing: it calls the operations and copies what they return, and the harness
 * compares.
 */
const [, , entry, requestsPath] = process.argv;
function send(line: string) {
  let bytes = Buffer.from(line + '\n');
  while (bytes.length) bytes = bytes.subarray(writeSync(3, bytes));
}

const cases = JSON.parse(readFileSync(requestsPath!, 'utf8')) as Request[][];
// `HANDSHAKE` of `p0-protocol`, as that parser expects it: no submitted code has run yet.
send('{"handshake": "p0-driver/1"}');
const { createApp } = await import(entry!);
for (const steps of cases) {
  const app = createApp();
  for (const request of steps) send(JSON.stringify(reply(app, request)));
}
// A timer the system left open must not hold the rule until its time limit.
process.exit(0);
