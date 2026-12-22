"""The joined rule of rule.ts for many campaigns at once, over the readings of R04.

f, o: rules obeyed out of 50 at the end, shape (campaigns, 10 blocks). df, do: finished systems.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent / "r04"))
from readings import A, B, MARGIN, NEEDED, duels, gates  # noqa: E402

FIRST = [
    "helps", "harms", "small gain", "no gain of 10", "inconclusive: a few runs carry it",
    "inconclusive: the projects disagree", "inconclusive: gain seen, not enough evidence",
    "inconclusive: no room", "inconclusive: not enough evidence",
]
MONEY = ["cheaper per finished system", "no saving", "nothing finished to compare", "no claim",
         "only F finished systems", "only S finished systems"]


# Each row is one of the 32 swaps of a project; it adds the 25 duels of whoever is then in team x
# (runs 0 to 4 are of x, 5 to 9 of y) against whoever is in team y.
_MASKS = (np.arange(32)[:, None] >> np.arange(5) & 1).astype(bool)
_OWN = np.concatenate([~_MASKS, _MASKS], axis=1)
_DUELS = (_OWN[:, :, None] & ~_OWN[:, None, :]).reshape(32, 100).astype(np.float32)


def wins(x, y, head=0):
    """At most 51 of the 1,024 swaps give x as many duels as it has. The head start goes in first."""
    halves = []
    for side in (A, B):
        ten = np.concatenate([x[:, side] + head, y[:, side]], axis=1)
        duel = np.sign(ten[:, :, None] - ten[:, None, :]).reshape(len(x), 100)
        halves.append(duel.astype(np.float32) @ _DUELS.T)
    total = halves[0][:, :, None] + halves[1][:, None, :]
    return (total >= total[:, :1, :1]).sum(axis=(1, 2)) <= 51


def first(f, p):
    gain = (f - p).sum(1)
    up, down, below = wins(f, p), wins(p, f), wins(p, f, MARGIN)
    better, big = up & gates(f, p), gain >= 10 * MARGIN
    apart = ((f - p)[:, A].sum(1) < 0) | ((f - p)[:, B].sum(1) < 0)
    ceiling = np.maximum(p[:, A].sum(1), p[:, B].sum(1)) > 5 * 42.5
    return np.select(
        [better & ~below, better, down & (gain < 0), big & apart, big, ~below, ceiling, up & (gain > 0)],
        [0, 4, 1, 5, 6, 8, 7, 2],
        3,
    )


def close(f, s):
    """A mean loss under 10 points in each project."""
    loss = s - f
    return (loss[:, A].sum(1) < 5 * MARGIN) & (loss[:, B].sum(1) < 5 * MARGIN)


def floor(df, least=4):
    return (df[:, A].sum(1) >= least) & (df[:, B].sum(1) >= least)


def money(f, s, df, ds, ratio, least=4):
    """ratio: total cost of F over the one of S, whole cents of S, all measured."""
    nf, ns = df.sum(1), ds.sum(1)
    claim = (ratio <= 80) & (nf >= ns) & close(f, s) & floor(df, least)
    return np.select(
        [(ratio >= 100) & (nf <= ns), (nf == 0) & (ns == 0), ns == 0, nf == 0, claim], [1, 2, 4, 5, 0], 3
    )


def today_money(f, s, ratio):
    """A money claim today: "worth it", or "better" at 80% of the cost or less."""
    return (ratio <= 80) & (duels(f, s, MARGIN) >= NEEDED) & ~(duels(s, f) >= NEEDED)


def ml(f, s, df, ds, ratio):
    """R05's recommendation, with the 37 duels of today."""
    nf, ns = df.sum(1), ds.sum(1)
    return today_money(f, s, ratio) & (ns > 0) & (nf >= ns) & close(f, s)


def relative(f, s, df, ds, ratio):
    """The candidate of #384: one finished system fewer is allowed, the cost is per finished system."""
    nf, ns = df.sum(1), ds.sum(1)
    return (
        (nf > 0) & (ns > 0) & (nf >= ns - 1) & close(f, s)
        & ((f == 0).sum(1) <= (s == 0).sum(1)) & (ratio * ns <= 80 * nf)
    )
