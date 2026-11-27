// SPDX-License-Identifier: EPL-2.0
//
// The types of the attributes of the agents of the suite in models/mscape/brookings/bb,
// which its methods are written against (docs/methods.md, "Typed attributes").
// Generated from its models by `npm run method-types`, and kept current by it: do not edit.

/** The root scape. */
export interface Scape {
  /** Number of agents. Number of beavers. (Legacy: the scape's size, 16.). */
  numberOfAgents: number;
  /** States. Machine states (legacy maxStati, 3). The static beaver has rules for 2 to 4. */
  states: number;
  /** Maximum transitions. A machine still running after this many transitions counts as not halting (legacy maxTrans, 50). */
  maxTransitions: number;
  /** Trials per step. Machines each beaver tries per step (legacy subStepPerStep, 100). */
  subStepsPerStep: number;
  /** Next state bits. Bits of the next state in a rule entry (legacy mode): 2 for fewer than four states, else 3, as 2 plus the States divided by four, in whole numbers. */
  readonly nextStateBits: number;
  /** Rule entries. The entries of a rule table: one for each state and symbol read, twice the States. */
  readonly subRules: number;
  /** Rule length. The bits of a rule table (legacy aRuleLength): each entry has an action bit, a move bit and the next state, (mode + 2) times the entries. */
  readonly ruleLength: number;
  /** Bits of the rules. The bits of the rules of a genetic beaver: 100 rule tables (legacy new Bga(100, aRuleLength)), or for a beaver of kind m, 100 two-entry sub-tables for each state, which is as many bits. */
  readonly rulesBits: number;
  /** Fitnesses. The fitnesses a genetic beaver keeps: 100 for each state, enough for a beaver of kind m, which has an algorithm for each (one of kind g uses the first 100). */
  readonly fitnessCount: number;
  /** Beavers of kind g. Beavers of kind g: those numbered 1, 4, 7, ... below the Number of agents, (n + 1) / 3 in whole numbers. */
  readonly wholeTableBeavers: number;
  /** Beavers of kind r. Beavers of kind r: those numbered 2, 5, 8, ... below the Number of agents, n / 3 in whole numbers. */
  readonly randomBeavers: number;
  /** Beavers of kind m. Beavers of kind m: those numbered 3, 6, 9, ... below the Number of agents, (n - 1) / 3 in whole numbers. */
  readonly stateBeavers: number;
}

/** The agent type `beaver`. */
export interface Beaver {
  /** Kind. How the beaver chooses its rule tables (legacy type), set when it is made, by its number. */
  kind: 's' | 'r' | 'g' | 'm';
  /** Most ones. The most ones a machine of the beaver's has left on the tape, of those that halted (legacy maxOnes). It starts at 0, so runs that do not halt (-1) never count. */
  maxOnes: number;
  /** Ones written. The ones the last machine left on the tape if it halted, else -1 (legacy writtenOnes). */
  writtenOnes: number;
  /** Total ones. The ones written by all the beaver's trials, -1 for each that did not halt. The legacy name is averageOnes, but it is a total: the mean is Mean ones. */
  averageOnes: number;
  /** Trials. The trials the beaver has made (legacy steps, which counts substeps). */
  steps: number;
  /** Mean ones. The mean ones written per trial, the total over the trials (legacy averageOnes / steps). */
  readonly meanOnes: number;
  /** First step. Whether the beaver has yet to take its first step (legacy firstTime): the static beaver tries one more machine in it. */
  firstTime: boolean;
  /** Rule table. The machine to try: for each state and symbol read, in the order 00, 01, 10, 11, 20, 21, ..., an action bit (the symbol written), a move bit (1 right, 0 left) and the next state, in Next state bits bits, the first the most significant (legacy aStringRule). Moving to a state numbered States or more halts the machine. */
  rule: readonly number[];
  /** Static rule, 2 states. The static beaver's rule for two states (legacy Bsr rule2): 00 -> 1R1, 01 -> 1L1, 10 -> 1L0, 11 -> 1L2. */
  staticRule2: readonly number[];
  /** Static rule, 3 states. The static beaver's rule for three states (legacy Bsr rule3): 00 -> 1R1, 01 -> 1L2, 10 -> 1L0, 11 -> 1R1, 20 -> 1L1, 21 -> 1R3. */
  staticRule3: readonly number[];
  /** Static rule, 4 states. The static beaver's rule for four states (legacy Bsr rule4): 00 -> 1R1, 01 -> 1L1, 10 -> 1L0, 11 -> 0L2, 20 -> 1R4, 21 -> 1L3, 30 -> 1R3, 31 -> 0R0. */
  staticRule4: readonly number[];
  /** Tape. The tape of the last machine, as it stopped: 512 cells (legacy tapeLength), blank (0) at the start of each trial, with the head in the middle. */
  tape: readonly number[];
  /** Transitions. The transitions the last machine made (legacy trans). Fewer than the Maximum transitions means it halted. */
  transitions: number;
  /** Last entry. The entry of the rule table the last machine used last (legacy p): the state times two, plus the symbol read. */
  lastSubRule: number;
  /** Entries used. Whether the last machine used each entry of its table, 1 or 0 (legacy subRuleUsed). */
  subRuleUsed: readonly number[];
  /** Entry credits. The credit of each entry of the last machine's table (legacy subRuleOnes), its part in the fitness. While the machine runs, each entry used so far gains one when a state is reached for the first time and when a 1 is written over a 0, and loses one when a 0 is written over a 1. When it halts, the entry used last also gains the ones on the tape; when it does not, each entry used loses what the entry used last had. */
  subRuleOnes: readonly number[];
  /** States reached. Whether the last machine reached each state, 1 or 0 (legacy statusUsed). */
  statusUsed: readonly number[];
  /** Rules. The rules of the genetic algorithm (legacy Bga rules), one after another: for a beaver of kind g, 100 rule tables; for one of kind m, 100 sub-tables of two entries for state 0, then 100 for state 1, and so on. Drawn at random at the start. */
  rules: readonly number[];
  /** New rules. The children of the last generation, laid out as the rules (legacy newRules). It starts as a copy of the rules, and is kept between generations because the legacy algorithm can fill a place from an earlier generation's children. */
  newRules: readonly number[];
  /** Fitness. The fitness of each rule, 100 for each algorithm, one after the other (legacy Bga fitness): for kind g the sum of the entry credits of the trial that used it; for kind m the sum of the credits of its state's two entries. */
  fitness: readonly number[];
  /** Current rule. For each algorithm (one for kind g, one for each state for kind m), the place of the rule being tried in its generation (legacy Bga currentRule), from 0 to 99. */
  currentRule: readonly number[];
}
