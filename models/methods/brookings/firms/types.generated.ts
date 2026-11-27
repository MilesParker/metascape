// SPDX-License-Identifier: EPL-2.0
//
// The types of the attributes of the agents of the suite in models/mscape/brookings/firms,
// which its methods are written against (docs/methods.md, "Typed attributes").
// Generated from its models by `npm run method-types`, and kept current by it: do not edit.

/** The root scape. */
export interface Scape {
  /** Employees. Number of employees. Fixed at 500 in the legacy model (nAgents); one twentieth of them act in each period. */
  employees: number;
  /** Economy of scale. The economy of scale factor: firm productivity per employee improves with firm size (legacy UtilityFunction.sigma, 1). Output is effort + sigma × effort ^ beta. */
  sigma: number;
  /** Returns exponent. The exponent of the economy of scale in the firm output equation (legacy UtilityFunction.beta, 2). */
  beta: number;
  /** Employees who act. How many employees act in a period: one twentieth of them (the legacy agentsPerIteration, nAgents / 20). The employees' rule Choose picks that many. */
  readonly actorsPerPeriod: number;
  /** Firms. The number of firms, which is also the place a new firm takes in the order of formation. Kept by the acts that found and dissolve firms. */
  firmCount: number;
}

/** The agent type `slot`. */
export interface Slot {
  /** Index. The slot's place row by row: its row times the width, plus its column. */
  readonly index: number;
}

/** The agent type `employee`. */
export interface Employee {
  /** Theta. Preference for income (inversely, for leisure), from 0 to 1 (legacy UtilityFunction.theta). */
  theta: number;
  /** Effort. Effort level in the current period, from 0 to 1 (legacy cpEffort). The legacy effort of the last period, lpEffort, is set and never read, and is not carried. */
  effort: number;
}

/** The agent type `firm`. */
export interface Firm {
  /** Effort. The total effort of the firm's members (legacy Firm.effort). */
  effort: number;
  /** Size. The number of the firm's members. */
  size: number;
  /** Place. The firm's place in the order of formation, from 0, among the firms there are: the place it has in the legacy list of firms, which closes up when a firm dissolves. */
  rank: number;
  /** Average effort. The average effort of its members (legacy getAvgEffort). */
  readonly avgEffort: number;
  /** Output per member. The firm's output over its number of members (legacy getAvgOutput). */
  readonly unitOutput: number;
  /** Share of the most output per member. Output per member over the greatest of any firm. */
  readonly outputShare: number;
  /** The cell the agent stands on, an agent of the model; an error if it stands on none. */
  readonly cell: Slot;
}
