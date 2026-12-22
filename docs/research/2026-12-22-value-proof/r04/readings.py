"""The readings under comparison. Scores are rules obeyed out of 50, so one unit is 2 points.

f and p have the shape (campaigns, 10 blocks); block b belongs to project b % 2.
"""

from itertools import product

import numpy as np

from designs import PROJECT

MARGIN = 5  # 10 points
NEEDED = 74  # 37 duels, in halves
ALPHA = 0.05
A, B = PROJECT == 0, PROJECT == 1


def duels(f, p, head=0):
    """Halves won by f over the 50 duels: 2 for a win, 1 for a tie."""
    total = 0
    for side in (A, B):
        gap = f[:, side, None] + head - p[:, None, side]
        total = total + ((gap > 0) * 2 + (gap == 0)).sum(axis=(1, 2))
    return total


def gates(f, p):
    """Observed gain of 10 points or more, and no project below P."""
    d = f - p
    return (
        (d.sum(1) >= 10 * MARGIN) & (d[:, A].sum(1) >= 0) & (d[:, B].sum(1) >= 0)
    )


def _sentence(f, p, f_wins, p_wins, p_wins_ahead):
    """The order of firstAnswer in value-reading.ts: 'helps', 'does not help' or 'inconclusive'."""
    better = gates(f, p) & f_wins
    harms = p_wins & (p.sum(1) > f.sum(1))
    ceiling = np.maximum(p[:, A].sum(1), p[:, B].sum(1)) > 5 * 42.5
    helps = better & ~p_wins_ahead
    no = ~better & (harms | (p_wins_ahead & ~ceiling))
    return helps, no, ~helps & ~no


def first_sentence(f, p):
    """Today's rule: 37 of the 50 duels."""
    return _sentence(
        f,
        p,
        duels(f, p) >= NEEDED,
        duels(p, f) >= NEEDED,
        duels(p, f, MARGIN) >= NEEDED,
    )


def p_blocks(f, p, swap, reference):
    """One-sided p over the swaps the draw could have given, all equally likely.

    What each place scored stays; only the team labels move. With the 1,024 swaps as reference the
    answer does not depend on `swap`, the order that ran; with a smaller set it does.
    """
    first_minus_second = (f - p) * swap
    drawable = first_minus_second.astype(np.float32) @ reference.T.astype(np.float32)
    return (drawable >= (f - p).sum(1)[:, None]).mean(1)


_KEEP = np.array(list(product((1, -1), repeat=5)))
_PLACE_VALUE = np.array([16, 8, 4, 2, 1])


def p_blocks_duels(f, p, swap, reference, head=0):
    """The same p with the duels of f, plus its head start, in place of the average gain."""
    won = []
    for side in (A, B):
        x = np.where(_KEEP == 1, f[:, None, side] + head, p[:, None, side])
        y = np.where(_KEEP == 1, p[:, None, side], f[:, None, side] + head)
        won.append(np.sign(x[..., :, None] - y[..., None, :]).sum(axis=(2, 3)))
    # Row of _KEEP that each swap of the reference set asks for, given the order that ran.
    flipped = reference[None] != swap[:, None]
    rows = np.arange(len(f))[:, None]
    total = sum(
        w[rows, flipped[:, :, side] @ _PLACE_VALUE] for w, side in zip(won, (A, B))
    )
    return (total >= (won[0][:, 0] + won[1][:, 0])[:, None]).mean(1)


def swap_sentence(f, p, swap, reference):
    """Today's rule with "37 of 50 duels" read as "p <= 5% over the swaps", and nothing else changed."""

    def wins(x, y, swap, head=0):
        return p_blocks_duels(x, y, swap, reference, head) <= ALPHA

    return _sentence(
        f, p, wins(f, p, swap), wins(p, f, -swap), wins(p, f, -swap, MARGIN)
    )


CHOICES = np.array(
    [[m >> i & 1 for i in range(10)] for m in range(1024) if bin(m).count("1") == 5]
)


def p_projects(f, p):
    """One-sided p over the 252 x 252 = 63,504 ways to name five of the ten runs of each project F."""
    n = len(f)
    counts = []
    for side in (A, B):
        ten = np.concatenate([f[:, side], p[:, side]], axis=1)
        sums = ten @ CHOICES.T
        counts.append(
            np.bincount(
                (sums + 251 * np.arange(n)[:, None]).ravel(), minlength=251 * n
            ).reshape(n, 251)
        )
    # tail[k]: ways of project B with a sum of k or more, for k up to 501.
    tail = np.zeros((n, 502), int)
    tail[:, :251] = counts[1][:, ::-1].cumsum(1)[:, ::-1]
    observed = f.sum(1)
    total = np.zeros(n, int)
    for a in range(251):
        need = np.clip(observed - a, 0, 501)
        total += counts[0][:, a] * tail[np.arange(n), need]
    return total / 252**2
