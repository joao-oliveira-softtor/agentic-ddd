/** The rule written twice, compared: rule.ts against the answers of `rates.py 6`. */
import { first, money } from './rule';

const seen: Record<string, number> = {};
const campaigns = await Bun.file(process.argv[2]!).json();
for (const c of campaigns) {
  const paid = money(
    { final: c.f, built: c.bf, cost: c.ratio },
    { final: c.s, built: c.bs, cost: 100 },
  );
  for (const [mine, other] of [
    [first(c.f, c.s), c.first],
    [paid, c.money],
  ]) {
    if (mine !== other)
      throw Error(`${mine}, not ${other}: ${JSON.stringify(c)}`);
    seen[mine] = (seen[mine] ?? 0) + 1;
  }
}
console.log(`${campaigns.length} campaigns, no difference:`, seen);
