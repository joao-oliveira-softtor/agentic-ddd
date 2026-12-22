/-!
The three problems and the round trip in Lean 4, with no Mathlib. `lean Proofs.lean` checks every
theorem and prints the counterexamples it finds. Numbers and lists have no size limit here.
-/

/-! ## (a) The cost bound -/

/-- With both counts and the cost of S above zero, the multiplied bound is the ratio. -/
theorem bound_is_ratio (cF nF cS nS : Rat) (hF : 0 < nF) (hS : 0 < nS) (hC : 0 < cS) :
    5 * cF * nS ≤ 4 * cS * nF ↔ (cF / nF) / (cS / nS) ≤ 4 / 5 := by
  have hb : 0 < cS * nF := Rat.mul_pos hC hF
  have e : (cS * nF) * ((cF / nF) / (cS / nS)) = cF * nS := by grind
  constructor <;> intro h
  · refine Rat.le_of_mul_le_mul_left ?_ hb
    grind
  · have := Rat.mul_le_mul_of_nonneg_left h (Rat.le_of_lt hb)
    grind

/-- Why `0 < nS` is there: if S never ran, "its cost per run" has no meaning, and still the bound holds for
every cost of F, so it says "cheap". (Lean takes x / 0 as 0, so the equivalence itself does not fail in Lean.) -/
theorem without_nS (cF nF cS : Int) (hF : 0 ≤ nF) (hC : 0 ≤ cS) : 5 * cF * 0 ≤ 4 * cS * nF := by
  have := Int.mul_nonneg hC hF
  grind

/-- A cost measured in part, completed in any way, stays in a band that `possibleBands` lists. -/
theorem partial_cost (f s f' s' : Int) (cutF cutS : Bool) (_ : 0 ≤ f) (_ : 0 ≤ s)
    (hf : if cutF then f ≤ f' else f' = f) (hs : if cutS then s ≤ s' else s' = s) :
    (100 * f' ≤ 80 * s' → cutS ∨ 100 * f ≤ 80 * s) ∧
    (100 * f' > 80 * s' ∧ f' < s' → (cutF ∨ 100 * f > 80 * s) ∧ (cutS ∨ f < s)) ∧
    (100 * f' > 80 * s' ∧ f' ≥ s' → cutF ∨ (100 * f > 80 * s ∧ f ≥ s)) := by
  cases cutF <;> cases cutS <;> simp at * <;> omega

/-! ## (b) The order -/

inductive State | pending | confirmed | cancelled deriving DecidableEq, Repr
inductive Command | confirm | cancel deriving DecidableEq, Repr
open State Command

/-- `none` is a refusal. `guarded := false` drops the condition of confirm. -/
def step (guarded : Bool) : State → Command → Option State
  | pending, confirm => some confirmed
  | s, confirm => if guarded then none else some (if s = cancelled then confirmed else s)
  | cancelled, cancel => none
  | _, cancel => some cancelled

/-- A refused command leaves the order as it was. -/
def run (guarded : Bool) (s : State) (cs : List Command) : State :=
  cs.foldl (fun s c => (step guarded s c).getD s) s

theorem confirmed_only_from_pending (s : State) (c : Command) (h : step true s c = some confirmed) :
    s = pending := by cases s <;> cases c <;> simp_all [step]

/-- For a history of any length: once cancelled, always cancelled. -/
theorem cancelled_is_final (cs : List Command) : run true cancelled cs = cancelled := by
  induction cs with
  | nil => rfl
  | cons c cs ih => cases c <;> simpa [run, step] using ih

theorem pending_can_be_confirmed : ∃ cs, run true pending cs = confirmed := ⟨[confirm], rfl⟩

theorem without_the_guard : ¬ ∀ cs, run false cancelled cs = cancelled :=
  fun h => absurd (h [confirm]) (by decide)

/-! ## (c) The second sentence -/

/-- A duel in halves; `m` is the head start of `a`. -/
def duel (m a b : Int) : Int := if a + m > b then 2 else if a + m = b then 1 else 0
def halves (m : Int) (F S : List Int) : Int := (F.map fun a => (S.map (duel m a)).sum).sum

/-- One project is a pair (runs of F, runs of S). The part of rule 3 that reads the scores. -/
def worthIt (m : Int) (ps : List (List Int × List Int)) : Bool :=
  (ps.map fun p => halves m p.1 p.2).sum ≥ 74 && (ps.map fun p => halves 0 p.2 p.1).sum < 74
def gap (ps : List (List Int × List Int)) : Int := (ps.map fun p => p.2.sum - p.1.sum).sum

/-- Sets of `n` runs with the given scores, each set once. -/
def runs : Nat → List Int → List (List Int)
  | 0, _ => [[]]
  | _, [] => []
  | n + 1, x :: xs => (runs n (x :: xs)).map (x :: ·) ++ runs (n + 1) xs

/-- Looks for "worth it" with F 10 points or more below S: ten runs each, so 100 in the sum. -/
def search : Option (List (List Int × List Int)) :=
  let sets := runs 5 [0, 40, 60, 80, 100]
  sets.findSome? fun F => sets.findSome? fun S =>
    let ps := [(F, S), (F, S)]
    if worthIt 10 ps && gap ps ≥ 100 then some ps else none

#eval match search with
  | some [(F, S), (F', S')] =>
    IO.println s!"REPLAY \{\"kind\":\"reading\",\"F\":[{F},{F'}],\"S\":[{S},{S'}],\"rules\":100,\"costF\":7,\"costS\":10,\"says\":\"worth-it\",\"gapAtLeast\":10}"
  | _ => IO.println "no counterexample found"

/-- The property as first written is false. The numbers are the ones `search` prints. -/
theorem c_is_false : ¬ ∀ ps, worthIt 10 ps → gap ps < 100 := fun h =>
  absurd (h [([0, 0, 0, 0, 0], [0, 0, 0, 0, 60]), ([0, 0, 0, 0, 0], [0, 0, 0, 0, 60])]
    (by decide)) (by decide)

/-- The corrected rule. The property holds by the added condition alone. -/
def corrected (ps : List (List Int × List Int)) : Bool := worthIt 10 ps && gap ps < 100
theorem corrected_holds (ps) (h : corrected ps) : gap ps < 100 := by simp_all [corrected]

/-- It is the smallest correction: every rule that is stricter than today's and has the property says
"worth it" only where the corrected one does. -/
theorem corrected_is_the_weakest (rule : List (List Int × List Int) → Bool)
    (stricter : ∀ ps, rule ps → worthIt 10 ps) (holds : ∀ ps, rule ps → gap ps < 100) :
    ∀ ps, rule ps → corrected ps := fun ps h => by simp [corrected, stricter ps h, holds ps h]

/-- One duel, for scores from 0 to 100: how far S can be above F, by who wins it. -/
theorem one_duel (a b : Int) (_ : 0 ≤ a) (_ : b ≤ 100) :
    b - a ≤ 90 - 45 * duel 10 a b + 5 * duel 0 b a := by
  simp only [duel]; repeat' split <;> omega

theorem one_run (a : Int) (ha : 0 ≤ a) (S : List Int) (hS : ∀ b ∈ S, b ≤ 100) :
    S.sum - S.length * a ≤
      90 * S.length - 45 * (S.map (duel 10 a)).sum + 5 * (S.map fun b => duel 0 b a).sum := by
  induction S with
  | nil => simp
  | cons b S ih =>
    have h1 := one_duel a b ha (hS b (by simp))
    have h2 := ih fun x hx => hS x (by simp [hx])
    simp only [List.sum_cons, List.length_cons, List.map_cons, Int.natCast_add, Int.add_mul]
    omega

theorem sum_add (F : List Int) (f g : Int → Int) :
    (F.map fun a => f a + g a).sum = (F.map f).sum + (F.map g).sum := by
  induction F with
  | nil => rfl
  | cons a F ih => simp only [List.map_cons, List.sum_cons, ih]; omega

/-- The halves of S do not depend on which team is counted first. -/
theorem swap (F S : List Int) :
    (F.map fun a => (S.map fun b => duel 0 b a).sum).sum = halves 0 S F := by
  induction S with
  | nil => induction F <;> simp_all [halves]
  | cons b S ih =>
    simp only [List.map_cons, List.sum_cons, sum_add, ih, halves]

/-- One project with teams of any size. -/
theorem one_project (F S : List Int) (hF : ∀ a ∈ F, 0 ≤ a) (hS : ∀ b ∈ S, b ≤ 100) :
    F.length * S.sum - S.length * F.sum ≤
      90 * (F.length * S.length) - 45 * halves 10 F S + 5 * halves 0 S F := by
  rw [← swap]
  induction F with
  | nil => simp [halves]
  | cons a F ih =>
    have h1 := one_run a (hF a (by simp)) S hS
    have h2 := ih fun x hx => hF x (by simp [hx])
    simp only [halves, List.sum_cons, List.length_cons, List.map_cons, Int.natCast_add, Int.add_mul,
      Int.mul_add] at *
    omega

/-- What "worth it" does promise today, for every score from 0 to 100: with two projects and five runs,
F averages less than 30.8 points below S (307 in the sum of ten runs). Z3 gives the exact limit, 25. -/
theorem todays_rule_promises (F S F' S' : List Int)
    (lF : F.length = 5) (lS : S.length = 5) (lF' : F'.length = 5) (lS' : S'.length = 5)
    (hF : ∀ a ∈ F, 0 ≤ a) (hS : ∀ b ∈ S, b ≤ 100) (hF' : ∀ a ∈ F', 0 ≤ a) (hS' : ∀ b ∈ S', b ≤ 100)
    (h : worthIt 10 [(F, S), (F', S')]) : gap [(F, S), (F', S')] ≤ 307 := by
  have h1 := one_project F S hF hS
  have h2 := one_project F' S' hF' hS'
  simp only [lF, lS, lF', lS'] at h1 h2
  simp [worthIt] at h
  simp [gap]
  omega

/-! ## The round trip of the start states -/

/-- `generate` writes the start states in order; `n` stands for any order of the names. -/
def written (l : List Nat) : List Nat := l.mergeSort

/-- The gate compares lists, so it passes exactly when the text was already in order. -/
theorem gate_passes_iff_in_order (l : List Nat) : written l = l ↔ l.Pairwise (· ≤ ·) := by
  constructor
  · intro h
    have := List.pairwise_mergeSort (le := fun a b : Nat => decide (a ≤ b))
      (by intro a b c; simp; omega) (by intro a b; simp; omega) l
    rw [written] at h; rw [h] at this; simpa using this
  · intro h
    exact List.mergeSort_of_pairwise (by simpa using h)

/-- The correction, for a list of any length: put both sides in order and the gate always passes. -/
theorem in_order_the_gate_passes (l : List Nat) : written (written l) = written l :=
  (gate_passes_iff_in_order _).2 (by
    have := List.pairwise_mergeSort (le := fun a b : Nat => decide (a ≤ b))
      (by intro a b c; simp; omega) (by intro a b; simp; omega) l
    simpa [written] using this)

#print axioms bound_is_ratio
#print axioms partial_cost
#print axioms cancelled_is_final
#print axioms c_is_false
#print axioms corrected_is_the_weakest
#print axioms todays_rule_promises
#print axioms in_order_the_gate_passes
