"""The three ways of ordering the campaign, and the F/P swaps each one could have drawn.

A campaign is 10 blocks of 4 places. Blocks 0, 2, 4, 6, 8 are project A and the others project B.
Order: an array of 10 rows, each with the place (0 to 3) of F, P, S and H.
Swap: a vector of 10 signs, +1 where F runs before P in the block and -1 where P runs first.
"""

from itertools import permutations, product

import numpy as np

BLOCKS = 10
PROJECT = np.arange(BLOCKS) % 2

ALL_SWAPS = np.array(list(product((1, -1), repeat=BLOCKS)))


def _balanced(swap):
    """F first in 5 of the 10 blocks, and in 2 or 3 of the 5 of each project."""
    first = [int(np.sum(swap[PROJECT == p] == 1)) for p in (0, 1)]
    return sorted(first) == [2, 3]


BALANCED_SWAPS = np.array([s for s in ALL_SWAPS if _balanced(s)])
REFERENCE = {"independent": ALL_SWAPS, "balanced": BALANCED_SWAPS}


def rotation(base="FPSH"):
    """The order of the design: the base line shifted by one place in each block.

    The design fixes neither the base line nor the step: the default is the order of its table.
    """
    return np.array(
        [[(base.index(arm) - b) % 4 for arm in "FPSH"] for b in range(BLOCKS)]
    )


_PLACES = np.array(list(permutations(range(4))))


def draw(design, n, rng):
    """n orders of a design, each an array (10 blocks, places of F, P, S, H)."""
    if design == "rotation":
        return np.broadcast_to(rotation(), (n, BLOCKS, 4))
    orders = _PLACES[rng.integers(24, size=(n, BLOCKS))]
    if design == "independent":
        return orders
    # Balanced: the draw above gives the two places of F and P; one of the 200 swaps says who goes first.
    swap = BALANCED_SWAPS[rng.integers(len(BALANCED_SWAPS), size=n)]
    pair = np.sort(orders[:, :, :2], axis=2)
    orders[:, :, 0] = np.where(swap == 1, pair[:, :, 0], pair[:, :, 1])
    orders[:, :, 1] = np.where(swap == 1, pair[:, :, 1], pair[:, :, 0])
    return orders


def swap_of(orders):
    return np.where(orders[..., 0] < orders[..., 1], 1, -1)
