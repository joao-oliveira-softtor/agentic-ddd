"""Checks of the readings against other people's code. Run: python check.py [campaigns.json]

SciPy counts the swaps; a loop over the 63,504 orders repeats p_projects; and the file, if named,
receives 3,002 campaigns for check-reader.ts, which puts them through the reader of the repository.
"""

import json
import sys
from itertools import combinations

import numpy as np
from scipy.stats import permutation_test

from designs import ALL_SWAPS, BALANCED_SWAPS, PROJECT
from readings import duels, first_sentence, p_blocks, p_blocks_duels, p_projects

rng = np.random.default_rng(37800)


# Limits that a random draw does not reach, as (F, P) by block: P wins 40 duels with the same average,
# above the ceiling; and one project where every F run is at zero.
EDGES = np.array(
    [
        ([43] * 8 + [48] * 2, [44] * 10),
        ([1, 0] * 5, [0, 5] * 5),
    ]
)


def some(n):
    """The limits, and n campaigns with gains, swings, ties and collapses of all sizes."""
    gain, swing = rng.uniform(-10, 15, (n, 1, 2)), rng.uniform(0.5, 9, (n, 1, 1))
    scores = rng.uniform(22, 44, (n, 1, 1)) + swing * rng.normal(size=(n, 10, 2))
    scores[:, :, 0] += gain[:, 0, PROJECT]
    scores[rng.random((n, 10, 2)) < 0.03] = 0
    rules = np.clip(np.rint(scores), 0, 50).astype(int)
    return (
        np.concatenate([EDGES[:, 0], rules[:, :, 0]]),
        np.concatenate([EDGES[:, 1], rules[:, :, 1]]),
    )


def scipy_p(f, p, statistic):
    return permutation_test(
        (f, p), statistic, permutation_type="samples", alternative="greater", n_resamples=np.inf
    ).pvalue


def by_hand(f, p):
    """p_projects, one order at a time."""
    ways = []
    for side in (0, 1):
        ten = [*f[PROJECT == side], *p[PROJECT == side]]
        ways.append([sum(c) for c in combinations(ten, 5)])
    return np.mean([a + b >= f.sum() for a in ways[0] for b in ways[1]])


def by_hand_balanced(f, p, swap):
    """The duels over the 200 balanced swaps, one at a time."""
    hits = 0
    for other in BALANCED_SWAPS:
        x, y = np.where(other == swap, f, p), np.where(other == swap, p, f)
        hits += duels(x[None], y[None])[0] >= duels(f[None], p[None])[0]
    return hits / 200


f, p = some(40)
swaps = BALANCED_SWAPS[rng.integers(200, size=len(f))]
ours = (
    p_blocks(f, p, swaps, ALL_SWAPS),
    p_blocks_duels(f, p, swaps, ALL_SWAPS),
    p_projects(f, p),
    p_blocks_duels(f, p, swaps, BALANCED_SWAPS),
)
for i in range(len(f)):
    theirs = (
        scipy_p(f[i], p[i], lambda x, y: x.sum() - y.sum()),
        scipy_p(f[i], p[i], lambda x, y: duels(x[None], y[None])[0]),
        by_hand(f[i], p[i]),
        by_hand_balanced(f[i], p[i], swaps[i]),
    )
    assert np.allclose([o[i] for o in ours], theirs), (i, theirs)
print(f"{len(f)} campaigns: the four p-values agree with SciPy or with a plain loop")

if len(sys.argv) > 1:
    f, p = some(3000)
    helps, no, _ = first_sentence(f, p)
    answers = np.select([helps, no], ["helps", "does-not-help"], "inconclusive")
    with open(sys.argv[1], "w") as out:
        json.dump(
            [
                {"f": [x[PROJECT == s].tolist() for s in (0, 1)], "p": [y[PROJECT == s].tolist() for s in (0, 1)], "answer": a}
                for x, y, a in zip(f, p, answers.tolist())
            ],
            out,
        )
