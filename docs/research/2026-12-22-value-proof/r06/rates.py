"""How often the joined rule says each thing. Run one part at a time: python rates.py <1 to 8> [campaigns]

Same noise as R04: normal, rounded to one rule in 50, kept between 0 and 100. Seeds: (380, part, cell).
"""
import json
import sys
from itertools import count

import numpy as np

from joined import (A, B, FIRST, MONEY, close, first, floor, ml, money, relative, today_money, wins)
from readings import first_sentence

PART = int(sys.argv[1])
N = int(sys.argv[2]) if len(sys.argv) > 2 else 20_000
SIDE = np.arange(10) % 2
_cell = count()


def rng():
    return np.random.default_rng([380, PART, next(_cell)])


def chunks(draw, measure):
    r = rng()
    return 100 * np.concatenate([measure(*draw(r, 2_500)) for _ in range(N // 2_500)]).mean(0)


def noisy(mean, swing, collapse=0.0):
    def draw(r, n):
        x = np.broadcast_to(mean, 2)[SIDE] + swing * r.normal(size=(n, 10))
        x[r.random((n, 10)) < collapse] = 0
        return np.clip(np.rint(x / 2), 0, 50).astype(int)
    return draw


def pair(f, p):
    return lambda r, n: (f(r, n), p(r, n))


def line(name, values):
    print(f"   {name:<44}" + "".join(f"{v:>8.2f}" for v in values), flush=True)


def head(title, columns):
    print(f"\n{title}\n   {'':<44}" + "".join(f"{c:>8}" for c in columns))


def part1():
    head("1. First sentence. P at 60. Today's helps; joined rule, each ending",
         ["today", "helps", "harms", "small", "no gain", "few", "disagree", "gain,ev", "room", "no evid"])

    def measure(f, p):
        said = first(f, p)
        return np.stack([first_sentence(f, p)[0], *[said == k for k in range(9)]], 1)

    for gain, swing in ((-10, 12), (0, 6), (0, 12), (0, 18), (5, 6), (5, 12), (10, 6), (10, 12), (15, 12), (20, 12),
                        ((20, 0), 12), ((30, 0), 6), ((30, 0), 12), ((25, -5), 12)):
        line(f"{gain}, swing {swing}",
             chunks(pair(noisy(60 + np.array(gain), swing), noisy(60, swing)), measure))
    for gain in (0, 15):
        line(f"{gain}, swing 12, 1 run in 10 at zero",
             chunks(pair(noisy(60 + gain, 12, 0.1), noisy(60, 12, 0.1)), measure))
    for swing in (12, 18):
        line(f"0, swing {swing}, both at 70", chunks(pair(noisy(70, swing), noisy(70, swing)), measure))


def delivering(chance, fail=92):
    """100 with that chance, or the given score. Every build is complete."""
    def draw(r, n):
        return np.where(r.random((n, 10)) < np.broadcast_to(chance, 2)[SIDE], 50, round(fail / 2))
    return draw


COLUMNS = ["today", "ML", "nofloor", "joined", "#384", "#384+4"]


def claims(ratio):
    def measure(f, s):
        df, ds = f == 50, s == 50
        c = relative(f, s, df, ds, ratio)
        return np.stack([today_money(f, s, ratio), ml(f, s, df, ds, ratio), money(f, s, df, ds, ratio, 0) == 0,
                         money(f, s, df, ds, ratio) == 0, c, c & floor(df)], 1)
    return measure


def part2():
    head("2. Money claims. Chance that F and S finish, cost of F (a failure scores 92 unless said)", COLUMNS)
    for f, s, ratio, bad in (
        (1, 1, 70, 92), (0.9, 0.9, 70, 92), (0.9, 0.9, 80, 92), (0.8, 0.8, 70, 92), (0.5, 0.5, 70, 92),
        (0.2, 0.2, 70, 92), (0, 0, 70, 92), (0.9, 1, 70, 92), (0.8, 1, 70, 92), (0.6, 1, 70, 92), (0.5, 0.8, 70, 92),
        (0.4, 0.5, 70, 92), (0.25, 0.3, 70, 92), (1, 0.8, 70, 92), (0.8, 0.8, 70, 0), (0.9, 0.8, 70, 0),
    ):
        line(f"{f:.0%} and {s:.0%}, {ratio}%" + (", failures of F at 0" if not bad else ""),
             chunks(pair(delivering(f, bad), delivering(s)), claims(ratio)))
    print("   Same price and same chance: every claim below is luck")
    for p in (0.9, 0.8, 0.5, 0.3):
        line(f"{p:.0%} and {p:.0%}, 100%", chunks(pair(delivering(p), delivering(p)), claims(100)))


def part3():
    head("3. Can the money sentence speak? S and F with this average and swing, cost 70%",
         ["S none", "S <90%", "nofloor", "joined", "today"])

    def measure(f, s):
        df, ds = f == 50, s == 50
        return np.stack([~ds.any(1), ~(s >= 45).any(1), money(f, s, df, ds, 70, 0) == 0,
                         money(f, s, df, ds, 70) == 0, today_money(f, s, 70)], 1)

    for mean, swing in ((60, 12), (70, 12), (80, 6), (80, 12), (85, 6), (90, 6), (90, 12), (95, 6)):
        line(f"average {mean}, swing {swing}", chunks(pair(noisy(mean, swing), noisy(mean, swing)), measure))
    print("   At least one of ten systems with 50 rules right, if rules failed independently (exact)")
    for each in (0.9, 0.95, 0.98, 0.99):
        line(f"each rule right {each:.0%}, one stage / two stages",
             [100 * (1 - (1 - each**k) ** 10) for k in (50, 100)])


def part4():
    print("\n4. Which conditions of the money claim do something? Random campaigns with cost 70%")
    r = rng()
    n = 100_000
    level = r.integers(0, 51, (n, 1, 4))
    spread = r.integers(1, 15, (n, 1, 4))
    x = np.clip(level + np.rint(spread * r.normal(size=(n, 10, 4))), 0, 50).astype(int)
    f, s = (np.where(SIDE == 0, x[:, :, i], x[:, :, i + 1]) for i in (0, 2))
    full = r.random((n, 10, 2)) < r.random((n, 1, 2))
    f, s = np.where(full[:, :, 0], 50, f), np.where(full[:, :, 1], 50, s)
    df, ds = f == 50, s == 50
    nf, ns = df.sum(1), ds.sum(1)
    worse, ahead = wins(s, f) & (f.sum(1) < s.sum(1)), wins(f, s, 5)
    base = (ns > 0) & (nf > 0)
    parts = {"F finishes as many": nf >= ns, "loss under 10 in each project": close(f, s), "S does not win": ~worse}
    print(f"   {n} campaigns, {base.sum()} where both finish something")
    for name in parts:
        rest = base & np.logical_and.reduce([v for k, v in parts.items() if k != name])
        print(f"   {name}: refuses {(rest & ~parts[name]).sum()} of the {rest.sum()} the others accept")
    full_rule = base & np.logical_and.reduce(list(parts.values()))
    print(f"   F winning with 10 points of head start would refuse {(full_rule & ~ahead).sum()} of {full_rule.sum()} more")


def part5():
    print("\n5. Does raising one run of F lose 'helps'? P at 60, F at 75, swing 12")
    r = rng()
    f, p = noisy(75, 12)(r, 5_000), noisy(60, 12)(r, 5_000)
    before = first(f, p)
    tried = lost = 0
    example = None
    for k in range(10):
        g = f.copy()
        g[:, k] = np.minimum(50, g[:, k] + r.integers(1, 15, len(f)))
        moved = (g[:, k] > f[:, k]) & (before == 0)
        after = first(g, p)
        bad = moved & (after != 0)
        tried, lost = tried + moved.sum(), lost + bad.sum()
        if example is None and bad.any():
            i = int(np.flatnonzero(bad)[0])
            example = [2 * f[i], 2 * p[i], 2 * g[i], FIRST[after[i]]]
    print(f"   {lost} of {tried} raises lose it")
    if example:
        for name, v in zip(("F", "P", "F with one run raised"), example):
            print(f"   {name}: project A {v[A].tolist()}, project B {v[B].tolist()}")
        print(f"   then: {example[3]}")


def part7():
    print("\n6. Is the 5% kept? 300 tables of scores by place, every one of the 1,024 draws, worst share in %")
    r = rng()
    signs = (np.arange(1024)[:, None] >> np.arange(10) & 1).astype(bool)
    worst = np.zeros(5)
    for k in range(300):
        level, spread = r.integers(10, 40), r.choice([1, 3, 8, 15])
        places = np.clip(np.rint(level + spread * r.normal(size=(10, 2))), 0, 45).astype(int)
        if k % 3 == 0:
            places[:, 1] = places[:, 0] - r.integers(0, 12, 10)
        f, p = np.where(signs, places[:, 0], places[:, 1]), np.where(signs, places[:, 1], places[:, 0])
        said, ahead = first(f, p), first(f + 5, p)
        worst = np.maximum(worst, 100 * np.array([
            (said == 0).mean(), (said == 1).mean(), (said <= 1).mean(), (said == 2).mean(),
            np.isin(ahead, [1, 2, 3]).mean()]))
    for name, v in zip(("helps, no effect", "harms, no effect", "helps or harms, no effect", "small gain, no effect",
                        "less than 10, when F is 10 above in every place"), worst):
        line(name, [v])
    head("   Only the averages are equal (60): how often helps", ["today", "joined", "+gate"])

    def measure(f, p):
        said = first(f, p) == 0
        # The gate: F has no more dead runs than P. Dead: 10% or less, what an empty system may score.
        return np.stack([first_sentence(f, p)[0], said, said & ((f <= 5).sum(1) <= (p <= 5).sum(1))], 1)

    def sometimes(value, chance, swing):
        def draw(r, n):
            x = np.where(r.random((n, 10)) < chance, value + swing * r.normal(size=(n, 10)), 0)
            return np.clip(np.rint(x / 2), 0, 50).astype(int)
        return draw
    for value, chance, swing in ((66.7, 0.9, 12), (70.6, 0.85, 6), (70.6, 0.85, 2), (75, 0.8, 6)):
        line(f"F {value} in {chance:.0%} of runs, else 0; swing {swing}",
             chunks(pair(sometimes(value, chance, swing), noisy(60, swing)), measure))
    print("   What the gate costs: a true gain of 15, swing 12")
    for dead in (0, 0.05, 0.1):
        line(f"{dead:.0%} of the runs of each team at zero",
             chunks(pair(noisy(75, 12, dead), noisy(60, 12, dead)), measure))


def part8():
    print("\n7. R02's limits are about the 37 duels. The same condition read with the swaps, by climbing")
    r = rng()
    n, best = 2_000, (0, None)
    s = r.integers(35, 51, (n, 10))
    f = np.clip(s - 3, 0, 50)
    for _ in range(4_000):
        g, t, rows = f.copy(), s.copy(), np.arange(n)
        for x in (g, t):
            k = r.integers(0, 10, n)
            x[rows, k] = np.where(r.random(n) < 0.6, r.integers(0, 51, n), x[rows, k])
        ok = wins(g, t, 5) & ~wins(t, g) & ((t - g).sum(1) >= (s - f).sum(1))
        f[ok], s[ok] = g[ok], t[ok]
    i = int(np.argmax((s - f).sum(1)))
    print(f"   F wins with 10 points of head start, S does not win, and F is {(s[i] - f[i]).sum() / 5:.1f} points below")
    print(f"   F {[(2 * f[i][k]).tolist() for k in (A, B)]}, S {[(2 * s[i][k]).tolist() for k in (A, B)]}")


def part6():
    """Campaigns for cross.ts, near the limits and with every ending."""
    r = rng()
    n = 3_000
    base = r.integers(0, 51, (n, 1))
    f, s = (np.clip(base + r.integers(-8, 9, (n, 1)) + np.rint(r.choice([1, 3, 6], (n, 1)) * r.normal(size=(n, 10))),
                    0, 50).astype(int) for _ in range(2))
    f, s = (np.where(r.random((n, 10)) < r.choice([0, 0.5, 0.9], (n, 1)), 50, x) for x in (f, s))
    bf, bs = (r.random((n, 10)) < 0.9 for _ in range(2))
    ratio = r.choice([60, 80, 81, 99, 100, 130], n)
    df, ds = (f == 50) & bf, (s == 50) & bs
    said = first(f, s)
    paid = np.array([money(f[i:i + 1], s[i:i + 1], df[i:i + 1], ds[i:i + 1], ratio[i])[0] for i in range(n)])

    def two(x):
        return [x[A].tolist(), x[B].tolist()]
    print(json.dumps([
        {"f": two(f[i]), "s": two(s[i]), "bf": two(bf[i]), "bs": two(bs[i]), "ratio": int(ratio[i]),
         "first": FIRST[said[i]], "money": MONEY[paid[i]]} for i in range(n)]))


[part1, part2, part3, part4, part5, part6, part7, part8][PART - 1]()
