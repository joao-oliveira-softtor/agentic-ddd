"""Asks cvc5 the queries that `z3_checks.py FOLDER` wrote: a second solver, with none of Z3's code.

    python -I cvc5_check.py FOLDER [NAME ...]

Exits 1 if the two solvers contradict each other; `unknown` (60 s ran out) is reported and is neither.
"""
import sys
import time
from pathlib import Path

import cvc5

failed = False
for path in sorted(Path(sys.argv[1]).glob('*.smt2')):
    name, expected, _ = path.name.split('.')
    if expected == 'unknown' or (sys.argv[2:] and name not in sys.argv[2:]):
        continue
    solver = cvc5.Solver(cvc5.TermManager())
    solver.setOption('tlimit-per', '60000')
    parser = cvc5.InputParser(solver)
    parser.setStringInput(cvc5.InputLanguage.SMT_LIB_2_6, '(set-logic ALL)\n' + path.read_text(), name)
    start = time.time()
    said = ''
    while not (command := parser.nextCommand()).isNull():
        said += command.invoke(solver, parser.getSymbolManager()).strip()
    failed |= {said, expected} == {'sat', 'unsat'}
    print(f'{name}: {said} in {time.time() - start:.2f} s (Z3: {expected})', flush=True)
sys.exit(1 if failed else 0)
