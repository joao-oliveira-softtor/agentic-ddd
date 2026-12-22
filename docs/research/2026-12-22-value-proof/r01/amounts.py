"""A contradiction that lives in the size of a number: listing small cases misses it, Z3 does not.

R1  An order is only confirmed after it is paid.          confirm only if received >= total
R2  A paid order can be confirmed.                        confirm must be accepted if received >= total
R14 Orders above 1,000.00 need the manager's approval.    confirm only if total <= 1,000.00 or approved

    python -I amounts.py
"""
import sys

from z3 import And, Bools, BoolVal, Implies, Ints, Not, Or, Solver, sat, substitute, unsat

LIMIT = 100_000  # cents


def small_cases(top):
    """The first case where R2 obliges and R14 forbids, listing amounts up to `top` cents."""
    for total in range(1, top + 1):
        for received in range(top + 1):
            for approved in (False, True):
                paid = received >= total
                if paid and not (total <= LIMIT or approved):
                    return total, received, approved
    return None


total, received = Ints('total received')
approved, accepted = Bools('approved accepted')
paid = received >= total
situation = And(total > 0, received >= 0)
r1 = Implies(accepted, paid)
r2 = Implies(paid, accepted)
r14 = Implies(accepted, Or(total <= LIMIT, approved))
r2_fixed = Implies(And(paid, Or(total <= LIMIT, approved)), accepted)


def situation_with_no_answer(*rules):
    """A situation where neither accepting nor refusing respects every rule."""
    solver = Solver()
    solver.add(situation)
    for answer in (True, False):
        solver.add(Not(And(*[substitute(r, (accepted, BoolVal(answer))) for r in rules])))
    return solver.check(), solver


print(f'listing amounts up to 5.00: {small_cases(500) or "no contradiction found"}')
answer, solver = situation_with_no_answer(r1, r2)
print(f'Z3, R1 and R2: {answer} (no situation without an answer, for any amount)')
ok = answer == unsat
answer, solver = situation_with_no_answer(r1, r2, r14)
ok &= answer == sat
if answer == sat:
    m = solver.model()
    print(f'Z3, R1, R2 and R14: contradiction when total={m[total]}, received={m[received]}, approved={m.eval(approved, model_completion=True)} (cents)')
answer, _ = situation_with_no_answer(r1, r2_fixed, r14)
print(f'Z3, with R2 promising only what R14 allows: {answer}')
sys.exit(0 if ok and answer == unsat else 1)
