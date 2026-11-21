// SPDX-License-Identifier: EPL-2.0
import {
  Array2DMoore,
  bool,
  CellOccupant,
  colors,
  defineModel,
  gridView,
  HostCell,
  int,
  real,
  rgb,
  Scape,
  Singleton,
  stat,
  timeSeriesView,
  type Random,
} from '@metascape/engine';

/** A site of the Schelling lattice, which knows where it sits in the list of free sites. */
export class SchellingCell extends HostCell {
  /** Index in the list of free cells, or -1 while occupied. */
  freeIndex = -1;
}

/** The sites nobody stands on, kept as a list so that a random free site costs O(1). */
class FreeCells {
  readonly cells: SchellingCell[] = [];

  register(cell: SchellingCell): void {
    cell.freeIndex = this.cells.length;
    this.cells.push(cell);
  }

  /** Occupies a random free cell for good, returning it; its slot is filled from the end. */
  take(random: Random): SchellingCell | undefined {
    if (this.cells.length === 0) return undefined;
    const index = random.int(0, this.cells.length);
    const cell = this.cells[index]!;
    const last = this.cells.pop()!;
    if (last !== cell) {
      this.cells[index] = last;
      last.freeIndex = index;
    }
    cell.freeIndex = -1;
    return cell;
  }

  /** Occupies a random free cell and frees `vacated` in its place; returns the cell taken. */
  swap(random: Random, vacated: SchellingCell): SchellingCell | undefined {
    if (this.cells.length === 0) return undefined;
    const index = random.int(0, this.cells.length);
    const cell = this.cells[index]!;
    this.cells[index] = vacated;
    vacated.freeIndex = index;
    cell.freeIndex = -1;
    return cell;
  }
}

/** A resident of one of two groups who wants enough neighbors of its own group. */
export class Resident extends CellOccupant<SchellingCell> {
  constructor(
    /** 0 or 1. */
    readonly group: number,
    private readonly tolerance: number,
    private readonly free: FreeCells,
  ) {
    super();
  }

  override initialize(): void {
    const home = this.free.take(this.random);
    if (home) this.moveTo(home);
    else this.die();
  }

  /**
   * The fraction of occupied neighboring cells holding the same group, or 1
   * when there are no neighbors at all (nothing to be unhappy about).
   */
  likeFraction(): number {
    const here = this.hostCell;
    if (!here) return 1;
    let like = 0;
    let occupied = 0;
    for (const neighbor of here.neighbors) {
      const other = neighbor.occupant as Resident | undefined;
      if (!other) continue;
      occupied++;
      if (other.group === this.group) like++;
    }
    return occupied === 0 ? 1 : like / occupied;
  }

  /** Whether the like-neighbor fraction is below the tolerance. */
  isUnhappy(): boolean {
    return this.likeFraction() < this.tolerance;
  }

  /** Moves to a random free cell if unhappy. */
  act(): void {
    const here = this.hostCell;
    if (!here || !this.isUnhappy()) return;
    const target = this.free.swap(this.random, here);
    if (target) this.moveTo(target);
  }
}

/**
 * Schelling's segregation model.
 */
export const schelling = defineModel({
  name: 'Schelling segregation (coded)',
  summary:
    'Residents who want only a few like neighbours still end up in sharply divided neighbourhoods.',
  tags: ['segregation', 'social'],
  description:
    "Thomas Schelling's segregation model ('Dynamic Models of Segregation', Journal of " +
    'Mathematical Sociology, 1971). Residents of two groups live on a grid with some empty ' +
    'sites and move to a random vacancy whenever too small a share of their neighbors is ' +
    'like themselves. Even a mild preference for like neighbors drives strongly segregated ' +
    'neighborhoods that nobody intended.',
  explorations: [
    {
      title: 'Very tolerant residents',
      description:
        'Lower the share of like neighbours each resident wants. How low before the pattern fades?',
      parameters: { tolerance: 0.25 },
    },
    {
      title: 'A crowded city',
      description: 'Fewer empty homes to move to: segregation forms more slowly, if at all.',
      parameters: { density: 0.97 },
    },
  ],
  parameters: {
    width: int(40, { min: 3, max: 300, label: 'Width', description: 'Number of columns.' }),
    height: int(40, { min: 3, max: 300, label: 'Height', description: 'Number of rows.' }),
    density: real(0.9, {
      min: 0,
      max: 1,
      label: 'Density',
      description: 'Fraction of sites that hold a resident.',
    }),
    ratio: real(0.5, {
      min: 0,
      max: 1,
      label: 'Group ratio',
      description: 'Fraction of residents who belong to the first group.',
    }),
    tolerance: real(0.4, {
      min: 0,
      max: 1,
      label: 'Tolerance',
      description:
        'A resident is unhappy when the share of like neighbors is below this threshold.',
    }),
    periodic: bool(false, {
      label: 'Periodic',
      description:
        'Make the town periodic (its edges join up, like a torus) instead of having hard edges.',
    }),
  },

  build(root) {
    const p = root.parameters;
    const free = new FreeCells();
    const town = root.add(
      new Scape<SchellingCell>({
        name: 'town',
        space: new Array2DMoore<SchellingCell>(),
        extent: [p.width, p.height],
        periodic: p.periodic,
        prototypeAgent: () => {
          const cell = new SchellingCell();
          free.register(cell);
          return cell;
        },
      }),
    );

    const count = Math.round(p.density * p.width * p.height);
    const firstGroup = Math.round(p.ratio * count);
    const residents = root.add(
      new Scape<Resident>({
        name: 'residents',
        size: count,
        prototypeAgent: (index) => new Resident(index < firstGroup ? 0 : 1, p.tolerance, free),
      }),
    );
    residents.addRule('relocate', (resident) => resident.act());

    residents.addStatCollector(stat.count('unhappy', (resident) => resident.isUnhappy()));
    residents.addStatCollector(
      stat.measure('like', (resident) => resident.likeFraction(), { statistics: ['mean'] }),
    );

    // The town as a whole: it stops the model once everyone has settled, at the start and
    // after every iteration, once the residents have moved.
    const settled = (): void => {
      if (residents.count((resident) => resident.isUnhappy()) === 0) root.stop('Nobody is unhappy');
    };
    root
      .add(new Scape({ name: 'settlement', space: new Singleton() }))
      .addInitialRule('stop when settled', settled, { randomExecution: false })
      .addRule('stop when settled', settled, { randomExecution: false, causesRemoval: false });

    const groupColors = [colors.blue, colors.orange] as const;
    const empty = rgb(236, 236, 238);
    town.addView(
      gridView<SchellingCell>({
        title: 'Town',
        scape: town,
        legend: [
          { color: colors.blue, label: 'Group A' },
          { color: colors.orange, label: 'Group B' },
          { color: empty, label: 'Empty' },
        ],
        cellColor: (cell) => {
          const resident = cell.occupant as Resident | undefined;
          return resident ? groupColors[resident.group]! : empty;
        },
        background: empty,
      }),
    );
    residents.addView(
      timeSeriesView({
        title: 'Unhappiness and segregation',
        series: ['unhappy', 'like.mean'],
        colors: { unhappy: colors.red, 'like.mean': colors.teal },
      }),
    );
  },
});
