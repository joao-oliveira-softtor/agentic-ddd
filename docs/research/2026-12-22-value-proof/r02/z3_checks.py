"""The three problems and the round trip in Z3, over real numbers of any size.

    python -I z3_checks.py [folder]   # with a folder, also writes each query as SMT-LIB 2

`unsat` means no counterexample exists in the model, `sat` comes with one. `unknown` is an answer too.
"""
import json
import sys
import time
from pathlib import Path

from z3 import (And, Bool, If, Implies, Int, Not, Or, Real, RealVal, Reals, Solver, Sum, sat, unknown,
                get_version_string)

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
failed = False


def ask(name, expected, constraints, timeout=60_000):
    """Checks one query; returns its model if there is one."""
    global failed
    solver = Solver()
    solver.set('timeout', timeout)
    solver.add(*constraints)
    start = time.time()
    answer = solver.check()
    seconds = time.time() - start
    note = f' ({solver.reason_unknown()})' if answer == unknown else ''
    failed |= str(answer) != expected
    print(f'{name}: {answer}{note} in {seconds:.2f} s' + ('' if str(answer) == expected else f' EXPECTED {expected}'),
          flush=True)
    if OUT:
        text = solver.to_smt2()
        (OUT / f'{name.split()[0]}.{expected}.smt2').write_text(text)
    return solver.model() if answer == sat else None


def replay(**counterexample):
    print('REPLAY ' + json.dumps(counterexample))


def number(model, term):
    return float(model.eval(term, model_completion=True).as_fraction())


# (a) The cost bound.
cF, nF, cS, nS = Reals('cF nF cS nS')
bound = 5 * cF * nS <= 4 * cS * nF
ratio = (cF / nF) / (cS / nS) <= RealVal(4) / 5
not_negative = [cF >= 0, nF >= 0, cS >= 0, nS >= 0]
ask('a1 the bound is the ratio when nF, nS and cS are positive', 'unsat',
    [cF >= 0, nF > 0, cS > 0, nS > 0, bound != ratio])
for name, zero in [('a2', nS), ('a3', nF), ('a4', cS)]:
    others = [x > 0 for x in (nF, nS, cS) if x is not zero]
    model = ask(f'{name} dropping {zero} > 0 lets the bound hold with no ratio', 'sat',
                [*not_negative, *others, zero == 0, bound, cF == cF, cF <= 1000, *([cF > 0] if zero is nS else [])])
    if model:
        whole = [number(model, x) for x in (cF, nF, cS, nS)]
        scale = 1
        while any(v * scale % 1 for v in whole):
            scale *= 2
        replay(kind='cost', **dict(zip(('cF', 'nF', 'cS', 'nS'), (int(v * scale) for v in whole))))

# Costs measured in part: `possibleBands` of value-reading.ts, against every real completion.
f, s, f2, s2 = Reals('f s f2 s2')
cutF, cutS = Bool('cutF'), Bool('cutS')
at_most = 100 * f <= 80 * s
possible = {'cheap': Or(cutS, at_most),
            'between': And(Or(cutF, Not(at_most)), Or(cutS, f < s)),
            'dear': Or(cutF, And(Not(at_most), f >= s))}
band = {'cheap': 100 * f2 <= 80 * s2,
        'between': And(100 * f2 > 80 * s2, f2 < s2),
        'dear': And(100 * f2 > 80 * s2, f2 >= s2)}
completion = [f >= 0, s >= 0, f2 >= f, s2 >= s, Implies(Not(cutF), f2 == f), Implies(Not(cutS), s2 == s)]
ask('a5 a completed cost never falls in a band the reader ruled out', 'unsat',
    [*completion, Or(*[And(band[b], Not(possible[b])) for b in band])])

# (b) The order: 0 pending, 1 confirmed, 2 cancelled; command 0 confirms, 1 cancels.


def step(before, command, after, guarded=True):
    allowed = If(command == 0, before == 0 if guarded else True, before != 2)
    return after == If(allowed, If(command == 0, 1, 2), before)


def trace(length, guarded):
    states = [Int(f's{i}') for i in range(length + 1)]
    commands = [Int(f'c{i}') for i in range(length)]
    return states, commands, [states[0] == 0, *[Or(c == 0, c == 1) for c in commands],
                              *[step(a, c, b, guarded) for a, c, b in zip(states, commands, states[1:])]]


def confirms_from_elsewhere(states):
    return Or(*[And(b == 1, a != 1, a != 0) for a, b in zip(states, states[1:])])


states, commands, path = trace(8, True)
ask('b1 (8 commands only) confirmed is entered only from pending', 'unsat', [*path, confirms_from_elsewhere(states)])
x, y, c = Int('x'), Int('y'), Int('c')
valid = [0 <= x, x <= 2, Or(c == 0, c == 1), step(x, c, y)]
ask('b2 (any length, one step from any state) the same, and cancelled is final', 'unsat',
    [*valid, Or(And(y == 1, x == 2), And(x == 2, y != 2), y < 0, y > 2)])
ask('b3 a pending order can be confirmed', 'sat', [*valid, x == 0, y == 1])
for length in range(1, 9):
    states, commands, path = trace(length, False)
    solver = Solver()
    solver.add(*path, confirms_from_elsewhere(states))
    if solver.check() == sat:
        model = solver.model()
        print(f'b4 without the guard of confirm: sat with {length} commands')
        replay(kind='order', commands=[['confirm', 'cancel'][model.eval(v).as_long()] for v in commands])
        break

# (c) The second sentence. A score is the number of rules obeyed out of `rules`, in order inside a team;
# with `Real` it is any point from 0 to 100, which covers every number of rules.


class Reading:
    def __init__(self, sort, rules):
        self.rules = rules
        self.F, self.S = ([[sort(f'{t}{p}{i}') for i in range(5)] for p in range(2)] for t in 'fs')
        teams = self.F + self.S
        total = [Sum([r for five in t for r in five]) for t in (self.F, self.S)]
        # Points F is below S on average, times rules / 10, so that it is whole when the scores are.
        self.gap = total[1] - total[0]
        self.above_half = total[0] * 2 >= 10 * rules
        # "Better" needs F to average more, so it never applies when F is below; the cost is at most 80%.
        close = [*[And(0 <= r, r <= rules) for five in teams for r in five],
                         *[a <= b for five in teams for a, b in zip(five, five[1:])],
                         self.halves(self.F, self.S, rules // 10) >= 74]
        s_wins = self.halves(self.S, self.F, 0) >= 74
        self.worth_it = [*close, Not(s_wins)]
        self.but_cheaper = [*close, s_wins]

    @staticmethod
    def halves(a, b, start):
        return Sum([If(p + start > q, 2, If(p + start == q, 1, 0)) for i in range(2) for p in a[i] for q in b[i]])

    def below(self, points):
        return self.gap * 10 >= RealVal(points) * self.rules

    def replay(self, model, points, says='worth-it'):
        F, S = ([[model.eval(r).as_long() for r in five] for five in t] for t in (self.F, self.S))
        replay(kind='reading', F=F, S=S, rules=self.rules, costF=7, costS=10, says=says, gapAtLeast=points)


ten, fifty, any_number = Reading(Int, 10), Reading(Int, 50), Reading(Real, 100)
for name, reading, points, more in [('c1', ten, 10, []), ('c2', fifty, 23.6, [fifty.above_half])]:
    model = ask(f'{name} worth it with F {points} points or more below S, {reading.rules} rules'
                + (', F at 50% or more' if more else ''), 'sat', [*reading.worth_it, reading.below(points), *more])
    if model:
        reading.replay(model, points)
ask('c1b with 10 rules it never reaches 22: the enumeration found 21', 'unsat', [*ten.worth_it, ten.below(22)])
ask('c3 with 50 rules it never reaches 23.8', 'unsat', [*fifty.worth_it, fifty.below(23.8)])
ask('c4 with any number of rules it reaches 24.999', 'sat',
    [*any_number.worth_it, any_number.below(24.999)])
ask('c5 and it never reaches 25', 'unsat', [*any_number.worth_it, any_number.below(25)])
corrected = [*any_number.worth_it, Not(any_number.below(10))]
ask('c6 corrected, worth it only below a gap of 10: (c) holds, by the added condition alone', 'unsat',
    [*corrected, any_number.below(10)])
ask('c7 the corrected rule can still say worth it with F below S', 'sat', [*corrected, any_number.gap > 0])
# Rule 2 uses the same count to say "not worth it, but cheaper, and less than 10 points worse".
model = ask('e1 "less than 10 points worse" with F 26.6 points below, 50 rules, F at 50% or more', 'sat',
            [*fifty.but_cheaper, fifty.below(26.6), fifty.above_half])
if model:
    fifty.replay(model, 26.6, 'not-worth-it/but-cheaper')
ask('e2 with 50 rules it never reaches 26.8', 'unsat', [*fifty.but_cheaper, fifty.below(26.8)])
ask('e3 with any number of rules, 27.999 points below', 'sat', [*any_number.but_cheaper, any_number.below(27.999)])
ask('e4 and never 28', 'unsat', [*any_number.but_cheaper, any_number.below(28)])
ask('c8 the query of c5 with 50 ms', 'unknown', [*any_number.worth_it, any_number.below(25)], timeout=50)

# The round trip: `generate` sorts the start states, the gate compares lists. Three different states.
rank = [Int(f'r{i}') for i in range(3)]
written = [Int(f'w{i}') for i in range(3)]
a_sort = [*[written[i] < written[i + 1] for i in range(2)], *[Or(*[w == r for r in rank]) for w in written]]
different = [rank[0] != rank[1], rank[1] != rank[2], rank[0] != rank[2]]
model = ask('d1 three start states that generate writes in another order', 'sat',
            [*different, *a_sort, Or(*[w != r for w, r in zip(written, rank)])])
if model:
    print(f'   text order {[model.eval(r).as_long() for r in rank]}, code order {[model.eval(w).as_long() for w in written]}')
print(f'Z3 {get_version_string()}')
sys.exit(1 if failed else 0)
