#!/usr/bin/env bun
import { main } from '../dist/cli/main.js';
const code = await main(process.argv.slice(2));
// Exit only after stdout drains: a hard exit right after a write cuts a piped output larger than the pipe buffer (#219).
process.stdout.end(() => process.exit(code));
