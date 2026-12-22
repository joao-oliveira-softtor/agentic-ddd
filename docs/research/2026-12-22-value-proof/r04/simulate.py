"""Simulated campaigns. Run one part at a time: python simulate.py <part, 1 to 10> [campaigns per cell]

P averages 60 points, the noise is normal, a score is rounded to a whole rule out of 50 (2 points)
and kept between 0 and 100. Every cell has its own generator, seeded with (378, part, cell).
"""

import sys
from itertools import count

import numpy as np

from designs import ALL_SWAPS, PROJECT, REFERENCE, draw, swap_of
from readings import (
    A,
    ALPHA,
    B,
    CHOICES,
    NEEDED,
    duels,
    first_sentence,
    gates,
    p_blocks,
    p_blocks_duels,
    p_projects,
    swap_sentence,
)

PART = int(sys.argv[1])
N = int(sys.argv[2]) if len(sys.argv) > 2 else 20_000
CHUNK = 2_500
_cell = count()

PLACE = np.arange(40).reshape(10, 4)  # the 40 places of the campaign, in order
ROTATION = draw("rotation", 1, None)[0]


def drift(orders, rng):
    return -20 * orders_place(orders) / 39


def orders_place(orders):
    """Place of F and P in the campaign, 0 to 39."""
    return PLACE[None, :, :1] + orders[:, :, :2]


def drop(orders, rng):
    """The service gets 20 points worse at a random moment and stays there."""
    return -20 * (orders_place(orders) >= rng.integers(1, 40, (len(orders), 1, 1)))


def first_place(orders, rng):
    return 10 * (orders[:, :, :2] == 0)


def each_place(orders, rng):
    return -5 * orders[:, :, :2]


def _wave(place, phase):
    return 10 * np.sin(2 * np.pi * (place + phase) / 16)


def wave(orders, rng):
    """A cycle as long as the rotation (16 runs), at the phase that favours F most in the rotation."""
    places = orders_place(ROTATION[None])[0]
    gain = [np.diff(_wave(places, h)[:, ::-1], axis=1).sum() for h in range(16)]
    return _wave(orders_place(orders), int(np.argmax(gain)))


def against_rotation(orders, rng):
    """The worst case for a fixed order: 10 points less in the places the rotation gives to P."""
    return -10 * (orders[:, :, :2] == ROTATION[None, :, 1:2])


def after_f(orders, rng):
    """The run right after a run of F loses 10 points: the team itself changes its neighbour."""
    places = orders_place(orders)
    # F never follows F inside a block, but it can open a block after an F that closed the last one.
    after = (places[:, :, :, None] == places[:, :, 0].reshape(-1, 1, 1, 10) + 1).any(3)
    return -10 * after


def campaigns(n, rng, gain, swing, design="independent", effect=None, shared=0.0, collapse=0.0):
    """Scores of F and P, in rules out of 50, and the swaps that ran."""
    orders = draw(design, n, rng)
    noise = np.sqrt(1 - shared) * rng.normal(size=(n, 10, 2)) + np.sqrt(
        shared
    ) * rng.normal(size=(n, 10, 1))
    points = 60 + swing * noise
    points[:, :, 0] += np.broadcast_to(gain, 2)[PROJECT]
    if effect:
        points += effect(orders, rng)
    points[rng.random((n, 10, 2)) < collapse] = 0
    rules = np.clip(np.rint(points / 2), 0, 50).astype(int)
    return rules[:, :, 0], rules[:, :, 1], swap_of(orders)


def measure(outcomes, **scenario):
    """The mean of each outcome over N campaigns, in percent."""
    rng = np.random.default_rng([378, PART, next(_cell)])
    rows = []
    for start in range(0, N, CHUNK):
        n = min(CHUNK, N - start)
        rows.append(np.stack(outcomes(*campaigns(n, rng, **scenario)), axis=1))
    return 100 * np.concatenate(rows).mean(0)


def line(name, values):
    print(f"   {name:<42}" + "".join(f"{v:>10.2f}" for v in values))


def head(title, columns):
    print(f"\n{title}\n   {'':<42}" + "".join(f"{c:>10}" for c in columns))


def today_and_candidate(f, p, swap):
    helps, no, open_ = first_sentence(f, p)
    fits = (f == 0).sum(1) <= (p == 0).sum(1)
    sign = p_blocks(f, p, swap, ALL_SWAPS) <= ALPHA
    return helps, open_, no, gates(f, p) & fits & sign


def published_numbers():
    head(
        "1. The F x P table of #386 (published values below each line)",
        ["helps", "inconcl.", "no", "candidate"],
    )
    for name, scenario, published in (
        ("0, 12", dict(gain=0, swing=12), (2.32, 49.63, 2.50)),
        ("+10, 6", dict(gain=10, swing=6), (51.22, 44.86, 51.23)),
        ("+10, 12", dict(gain=10, swing=12), (41.76, 54.21, 43.63)),
        ("+10, 18", dict(gain=10, swing=18), (26.45, 69.45, 28.80)),
        ("+15, 12", dict(gain=15, swing=12), (75.48, 24.08, 77.26)),
        ("+20, 12", dict(gain=20, swing=12), (94.01, 5.96, 94.74)),
        ("+15, 12, 10% collapse", dict(gain=15, swing=12, collapse=0.1), (49.81, 49.46, 37.16)),
        ("+10, 12, half the noise shared", dict(gain=10, swing=12, shared=0.5), (42.56, 56.12, 50.55)),
        ("+25 and -5, 12", dict(gain=(25, -5), swing=12), (18.53, 80.31, 20.42)),
    ):
        got = measure(today_and_candidate, **scenario)
        line(name, got)
        z = [
            (a - b) / np.sqrt(b * (100 - b) * (1 / N + 1 / 50_000))
            for a, b in zip(got[[0, 1, 3]], published)
        ]
        print(
            f"      published {published}; distance in standard errors: "
            + ", ".join(f"{v:+.1f}" for v in z)
        )


def readings(reference):
    def outcomes(f, p, swap):
        ok = gates(f, p)
        average = p_blocks(f, p, swap, reference) <= ALPHA
        duel = p_blocks_duels(f, p, swap, reference) <= ALPHA
        projects = p_projects(f, p) <= ALPHA
        return (
            duels(f, p) >= NEEDED,
            duel,
            average,
            projects,
            first_sentence(f, p)[0],
            ok & duel,
            ok & average,
            ok & projects,
            ok,
        )

    return outcomes


COLUMNS = ["37", "sw.duel", "sw.avg", "proj", "37+g", "sw.duel+g", "sw.avg+g", "proj+g", "g only"]


def power():
    head(
        "2. Independent draw, nothing else going on. g: observed gain of 10 or more, no project below P",
        COLUMNS,
    )
    for gain in (0, 5, 10, 15, 20):
        for swing in (6, 12, 18):
            line(
                f"gain {gain}, swing {swing}",
                measure(readings(ALL_SWAPS), gain=gain, swing=swing),
            )
    for gain in ((25, -5), (20, 0), (10, -10)):
        line(f"gain {gain}, swing 12", measure(readings(ALL_SWAPS), gain=gain, swing=12))
    for name, extra in (
        ("gain 0, swing 2 (many ties)", dict(gain=0, swing=2)),
        ("gain 0, swing 1 (mostly ties)", dict(gain=0, swing=1)),
        ("gain 0, swing 12, 10% collapse", dict(gain=0, swing=12, collapse=0.1)),
        ("gain 15, swing 12, 10% collapse", dict(gain=15, swing=12, collapse=0.1)),
        ("gain 0, swing 12, half shared", dict(gain=0, swing=12, shared=0.5)),
        ("gain 10, swing 12, half shared", dict(gain=10, swing=12, shared=0.5)),
    ):
        line(name, measure(readings(ALL_SWAPS), **extra))


def orders(gain):
    effects = {
        "nothing": None,
        "drift: 20 points lost along the campaign": drift,
        "drop of 20 points at a random moment": drop,
        "first place of a block: +10": first_place,
        "each place of a block: -5": each_place,
        "wave of +-10, as long as the rotation": wave,
        "-10 where the rotation puts P": against_rotation,
        "-10 for the run right after F": after_f,
    }
    head(f"{PART}. Order of the campaign: gain {gain}, swing 12", COLUMNS)
    for name, effect in effects.items():
        print(f"   {name}")
        for design in ("rotation", "independent", "balanced"):
            reference = REFERENCE.get(design, ALL_SWAPS)
            got = measure(
                readings(reference), gain=gain, swing=12, design=design, effect=effect
            )
            line(f"  {design}", got)


def whole_sentence():
    head(
        "5. The whole first sentence: 37 duels, and the same rule with p <= 5% over the 1,024 swaps",
        ["helps", "no", "inconcl.", "helps", "no", "inconcl."],
    )

    def outcomes(f, p, swap):
        return *first_sentence(f, p), *swap_sentence(f, p, swap, ALL_SWAPS)

    for gain in (-10, 0, 5, 10, 15, 20):
        line(f"gain {gain}, swing 12", measure(outcomes, gain=gain, swing=12))


def each_project():
    head(
        "6. The price of a claim about each project: p <= 5% in both",
        ["blocks", "projects"],
    )

    def outcomes(f, p, swap):
        wins_all = ((f - p) > 0).all(1)  # 1 swap in 32 is the only one at or below 5%
        both = [p_one_project(f[:, side], p[:, side]) <= ALPHA for side in (A, B)]
        return wins_all, both[0] & both[1]

    for gain in (0, 10, 15, 20):
        line(f"gain {gain}, swing 12", measure(outcomes, gain=gain, swing=12))


def p_one_project(f, p):
    ten = np.concatenate([f, p], axis=1)
    return (ten @ CHOICES.T >= f.sum(1)[:, None]).mean(1)


def smallest_gain():
    head("7. True gain that gives 'sw.duel+g' 80% of the time, read between steps of 2", ["points"])

    def outcomes(f, p, swap):
        return (gates(f, p) & (p_blocks_duels(f, p, swap, ALL_SWAPS) <= ALPHA),)

    for swing, low in ((6, 10), (12, 14), (18, 20)):
        gains = np.arange(low, low + 7, 2)
        rates = [measure(outcomes, gain=g, swing=swing)[0] for g in gains]
        assert rates[0] < 80 < rates[-1]
        line(f"swing {swing}", [np.interp(80, rates, gains)])


def collapses():
    """What costs power when 1 run in 10 falls to zero: the count, or asking F not to collapse more."""
    head(
        "8. gain 15, swing 12, 10% collapse; +c: F has no more collapses than P",
        ["37+g", "37+g+c", "sw.duel+g", "+c", "sw.avg+g", "+c"],
    )

    def outcomes(f, p, swap):
        fits = (f == 0).sum(1) <= (p == 0).sum(1)
        today = first_sentence(f, p)[0]
        duel = swap_sentence(f, p, swap, ALL_SWAPS)[0]
        average = gates(f, p) & (p_blocks(f, p, swap, ALL_SWAPS) <= ALPHA)
        return today, today & fits, duel, duel & fits, average, average & fits

    line("", measure(outcomes, gain=15, swing=12, collapse=0.1))


def lost_runs():
    """Teams equal, but 3 runs in 10 fall in a bad moment (-25). A run lost there is done again, at a normal one."""
    head(
        "9. gain 0, swing 12: bad moments, and how many of those runs are lost and repeated",
        ["37+g", "sw.duel+g", "sw.duel"],
    )

    def lost(of_f, of_p):
        def effect(orders, rng):
            bad = rng.random((len(orders), 10, 2)) < 0.3
            repeated = rng.random(bad.shape) < np.array([of_f, of_p])
            return -25 * (bad & ~repeated)

        return effect

    def outcomes(f, p, swap):
        duel = p_blocks_duels(f, p, swap, ALL_SWAPS) <= ALPHA
        return first_sentence(f, p)[0], gates(f, p) & duel, duel

    for of_f, of_p in ((0.2, 0.2), (0.6, 0.6), (0.6, 0.2)):
        line(
            f"F {of_f:.0%}, P {of_p:.0%}",
            measure(outcomes, gain=0, swing=12, effect=lost(of_f, of_p)),
        )


def spread():
    """Same average, different shape: the count of duels sees more than averages (Hart, 2001)."""
    head(
        "10. Averages equal, shapes different; +c: F has no more collapses than P",
        ["37+g", "sw.duel+g", "+c", "sw.duel", "sw.avg"],
    )

    def outcomes(f, p, swap):
        duel = p_blocks_duels(f, p, swap, ALL_SWAPS) <= ALPHA
        average = p_blocks(f, p, swap, ALL_SWAPS) <= ALPHA
        fits = (f == 0).sum(1) <= (p == 0).sum(1)
        ok = gates(f, p) & duel
        return first_sentence(f, p)[0], ok, ok & fits, duel, average

    f_collapses = np.array((0.1, 0))
    for name, scenario in (
        ("F swings 18, P 6", dict(gain=0, swing=np.array((18, 6)))),
        ("F swings 6, P 18", dict(gain=0, swing=np.array((6, 18)))),
        # 66.7 in 9 runs of 10 and zero in the other: 60 on average.
        ("swing 12, 1 F run in 10 at zero, others 66.7", dict(gain=20 / 3, swing=12, collapse=f_collapses)),
        ("swing 6, 1 F run in 10 at zero, others 66.7", dict(gain=20 / 3, swing=6, collapse=f_collapses)),
    ):
        line(name, measure(outcomes, **scenario))


if __name__ == "__main__":
    print(f"{N} campaigns per cell; the standard error of a rate is at most {50 / np.sqrt(N):.2f} points")
    PARTS = {
        1: published_numbers,
        2: power,
        3: lambda: orders(0),
        4: lambda: orders(15),
        5: whole_sentence,
        6: each_project,
        7: smallest_gain,
        8: collapses,
        9: lost_runs,
        10: spread,
    }
    PARTS[PART]()
