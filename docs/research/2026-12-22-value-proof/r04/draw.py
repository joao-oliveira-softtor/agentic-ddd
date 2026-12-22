"""The proposed draw of the order. Run: python draw.py <seed: 64 hexadecimal digits>

The four teams of a block have 24 orders, listed alphabetically (FHPS, FHSP, ... SPHF). Block b, from 1
to 10, takes the order number SHA-256("<seed>:<b>") mod 24. Nothing else enters.
"""

import re
import sys
from hashlib import sha256
from itertools import permutations

ORDERS = sorted("".join(p) for p in permutations("FPSH"))


def order_of(seed, block):
    return ORDERS[int(sha256(f"{seed}:{block}".encode()).hexdigest(), 16) % 24]


if __name__ == "__main__":
    seed = sys.argv[1]
    if not re.fullmatch("[0-9a-f]{64}", seed):
        sys.exit("the seed is 64 lower-case hexadecimal digits")
    for block in range(1, 11):
        print(f"block {block:>2}  project {'AB'[(block - 1) % 2]}  {order_of(seed, block)}")
