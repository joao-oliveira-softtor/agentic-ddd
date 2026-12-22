"""Everything that can be counted without a random draw. Run: python exact.py"""

from collections import Counter
from itertools import combinations, permutations, product

import numpy as np

from designs import ALL_SWAPS, BALANCED_SWAPS, BLOCKS, PROJECT, rotation, swap_of
from readings import ALPHA, NEEDED, duels, first_sentence, p_blocks_duels


def halves(f, p):
    return sum(2 * (x > y) + (x == y) for x in f for y in p)


def null_of_the_duels():
    print("1. Null of the 37 duels: every order of the 10 runs of a project equally likely, no ties")
    one = Counter()
    for f in combinations(range(10), 5):
        one[halves(f, [i for i in range(10) if i not in f])] += 1
    total = sum(one.values())
    for need in (36, 37, 38):
        hits = sum(
            one[a] * one[b] for a in one for b in one if a + b >= 2 * need
        )
        print(f"   {need}+ of 50: {hits:,} of {total**2:,} = {100 * hits / total**2:.3f}%")
    var = 2 * sum(n * (h / 2 - 12.5) ** 2 for h, n in one.items()) / total
    print(
        f"   standard deviation of the count: {var**0.5:.2f} duels; of 50 independent fair duels: {12.5**0.5:.2f}"
    )
    tail = sum(binomial(50, k) for k in range(37, 51)) / 2**50
    print(f"   37+ of 50 independent fair duels would be {100 * tail:.3f}%")


def binomial(n, k):
    out = 1
    for i in range(k):
        out = out * (n - i) // (i + 1)
    return out


def rotations():
    print("\n2. The rotation: blocks where F runs before P, for each base line (step of one place)")
    for tail in permutations("PSH"):
        base = "F" + "".join(tail)
        for start in range(4):
            line = base[start:] + base[:start]
            swap = swap_of(rotation(line)[None])[0]
            a, b = (int((swap[PROJECT == p] == 1).sum()) for p in (0, 1))
            print(f"   {line}: project A {a} of 5, project B {b} of 5, total {a + b} of 10")
    places = rotation()
    adjacent = int((places[:, 1] - places[:, 0] == 1).sum())
    print(f"   {'FPSH'}: P runs right after F, inside the block, in {adjacent} of 10")


def smallest_p():
    print("\n3. Smallest p and largest p at or below 5%")
    for name, m in (
        ("independent draw", len(ALL_SWAPS)),
        ("balanced draw", len(BALANCED_SWAPS)),
        ("by project", 252**2),
        ("one project, 5 blocks", 32),
        ("one project, 252 orders", 252),
        ("two projects as the unit", 4),
    ):
        k = m // 20
        size = f"{k:,}/{m:,} = {100 * k / m:.3f}%" if k else "none"
        print(f"   {name}: {m:,} equal chances, smallest p {100 / m:.4f}%, largest usable {size}")


def order_effect_only():
    print("\n4. No difference between the teams; whoever runs first in a block scores 1, the other 0")
    for name, swaps in (("independent", ALL_SWAPS), ("balanced", BALANCED_SWAPS)):
        firsts = (swaps == 1).sum(1)
        # Each project gives 5 duels for each block where F is first, ties counted as halves.
        duel = 100 * (5 * firsts >= 37).mean()
        print(f"   {name}: 37 duels in {duel:.2f}% of the draws; F first in 8+ blocks in {100 * (firsts >= 8).mean():.2f}%")


def matchings(ranks):
    """Every way to split ten different scores into five blocks of two."""
    if not ranks:
        yield ()
        return
    low, rest = ranks[0], ranks[1:]
    for i, high in enumerate(rest):
        for more in matchings(rest[:i] + rest[i + 1 :]):
            yield ((low, high), *more)


def duel_profiles():
    """Per project: for each set of scores by place, the 32 (blocks with F first, duels won)."""
    signs = list(product((0, 1), repeat=5))
    kept = {}
    for pairs in matchings(tuple(range(10))):
        won = {}
        for s in signs:
            f = [pair[i] for pair, i in zip(pairs, s)]
            p = [pair[1 - i] for pair, i in zip(pairs, s)]
            won[s] = halves(f, p) // 2
        for flip in signs:  # which of the two scores belongs to the first place
            seen = np.zeros((6, 26), int)
            for s in signs:
                seen[sum(a ^ b for a, b in zip(s, flip)), won[s]] += 1
            kept[seen.tobytes()] = (seen, pairs, flip)
    return list(kept.values())


def worst_case_of_the_duels():
    print("\n5. The 37 duels under a drawn order: the worst scores by place, no ties, teams equal")
    profiles = duel_profiles()
    counts = np.array([seen for seen, _, _ in profiles])
    tail = counts[:, :, ::-1].cumsum(2)[:, :, ::-1]  # duels or more

    def worst(cells):
        best = (0, None)
        for i in range(len(profiles)):
            hits = np.zeros(len(profiles), int)
            for ka, kb in cells:
                for won in range(12, 26):
                    if counts[i, ka, won]:
                        hits += counts[i, ka, won] * tail[:, kb, 37 - won]
            j = int(hits.argmax())
            if hits[j] > best[0]:
                best = (int(hits[j]), (profiles[i][1:], profiles[j][1:]))
        return best

    print(f"   {len(profiles)} different profiles of a project")
    for name, cells, total in (
        ("independent", list(product(range(6), repeat=2)), 1024),
        ("balanced", [(2, 3), (3, 2)], 200),
    ):
        hits, where = worst(cells)
        print(f"   {name}: at most {hits} of {total} = {100 * hits / total:.2f}%")
        print(f"      reached by {where}")


def wrong_reference():
    print("\n6. A balanced draw read with the 1,024 swaps: the largest error found")
    rng = np.random.default_rng(378)
    best, kept = 0, None
    for _ in range(300):
        g = rng.integers(0, 26, BLOCKS) * BALANCED_SWAPS[rng.integers(200)]
        rate = wrong_rate(g)
        for _ in range(150):
            other = g.copy()
            other[rng.integers(BLOCKS)] = rng.integers(-25, 26)
            new = wrong_rate(other)
            if new >= rate:
                g, rate = other, new
        if rate > best:
            best, kept = rate, g
    print(f"   {100 * best:.1f}% of the draws give p <= 5% (a search, so the true maximum is this or more)")
    print(f"   first minus second place, by block, in rules: {kept.tolist()}")


def wrong_rate(g):
    """Share of the 200 balanced draws that the 1,024 swaps call p <= 5%."""
    all_sums = np.sort(ALL_SWAPS @ g)
    drawn = BALANCED_SWAPS @ g
    p = (1024 - np.searchsorted(all_sums, drawn)) / 1024
    return (p <= 0.05).mean()


def one_project_is_enough():
    print("\n7. A gain in one project only: A +10 rules in each block, B equal")
    d = np.where(PROJECT == 0, 10, 0)
    p = (ALL_SWAPS @ d >= d.sum()).mean()
    print(f"   p over the 1,024 swaps = {100 * p:.3f}%")


def by_place(pairs, flips):
    """The scores of a worst case of part 5, by place, 3 rules (6 points) apart."""
    return [
        (15 + 3 * pair[1 - flip], 15 + 3 * pair[flip])
        for pair, flip in zip(pairs, flips)
    ]


def interleave(a, b):
    return np.array([row for both in zip(a, b) for row in both])


def level_of_the_swap_test():
    print("\n8. Teams equal: largest share of draws where F looks better, over fixed scores by place")
    rng = np.random.default_rng(3788)
    tables = [rng.integers(0, 51, (BLOCKS, 2)) for _ in range(60)]
    tables += [rng.integers(28, 33, (BLOCKS, 2)) for _ in range(60)]  # many ties
    steps = by_place(((0, 6), (1, 7), (2, 8), (3, 9), (4, 5)), (0, 0, 0, 0, 0))
    tables.append(interleave(steps, steps))  # worst of the independent draw
    tables.append(  # worst of the balanced draw
        interleave(
            by_place(((0, 4), (1, 8), (2, 6), (3, 7), (5, 9)), (0, 1, 0, 0, 0)),
            by_place(((0, 9), (1, 5), (2, 6), (3, 7), (4, 8)), (1, 0, 0, 0, 0)),
        )
    )
    tables.append(  # with ties, found by the reviewer of this note
        interleave(
            ((4, 11), (2, 8), (0, 7), (5, 5), (7, 0)),
            ((10, 3), (8, 0), (10, 3), (9, 1), (5, 5)),
        )
    )
    for name, swaps in (("independent", ALL_SWAPS), ("balanced", BALANCED_SWAPS)):
        rates = 100 * np.array([level(t, swaps) for t in tables]).max(axis=0)
        print(
            f"   {name}, {len(tables)} tables: swap test {rates[0]:.2f}%, 37 duels {rates[1]:.2f}%, today's 'helps' {rates[2]:.2f}%"
        )


def symmetric_differences():
    print("\n9. No draw: differences F - P symmetric around zero, blocks independent (found by the reviewer)")
    # A block gives (F, P) = (a + g, a) or (b, b + g), with equal chances.
    g = np.array(((11, 4), (10, 18), (5, 1), (6, 15), (2, 4))).ravel()
    a = np.array(((6, 26), (5, 16), (6, 1), (15, 26), (11, 1))).ravel()
    b = np.array(((12, 5), (29, 20), (29, 22), (0, 28), (10, 17))).ravel()
    f = np.where(ALL_SWAPS == 1, a + g, b)
    p = np.where(ALL_SWAPS == 1, a, b + g)
    hits = int((p_blocks_duels(f, p, ALL_SWAPS, ALL_SWAPS) <= ALPHA).sum())
    print(f"   the 1,024 swaps, counting duels, find F better in {hits} of 1,024 = {100 * hits / 1024:.2f}%")


def level(table, swaps):
    """Share of the draws where each reading finds F better, when the place alone sets the score."""
    f = np.where(swaps == 1, table[:, 0], table[:, 1])
    p = np.where(swaps == 1, table[:, 1], table[:, 0])
    return (
        (p_blocks_duels(f, p, swaps, swaps) <= ALPHA).mean(),
        (duels(f, p) >= NEEDED).mean(),
        first_sentence(f, p)[0].mean(),
    )


if __name__ == "__main__":
    assert BLOCKS == 10
    null_of_the_duels()
    rotations()
    smallest_p()
    order_effect_only()
    worst_case_of_the_duels()
    wrong_reference()
    one_project_is_enough()
    level_of_the_swap_test()
    symmetric_differences()
