// SPDX-License-Identifier: EPL-2.0
// Translated from core_library.metaabm in the Eclipse Agent Modeling Platform
// (org.eclipse.amp.amf.acore/src/model), made available under the Eclipse
// Public License. The mscape metamodel it is written in is derived from the MetaABM
// metamodel: see ./types.ts.
import type { Library } from './types';

/**
 * The core function library: every built-in function a sink (query or
 * evaluate) can name, with its typed input and output prototypes.
 *
 * This is the function library of AMP's `core_library.metaabm`, as data.
 * Implementations come with the interpreter. The list functions `item` and
 * `length` and the random functions `randomMember` and `randomWeighted` were
 * left out with arrays (R3) and are back with them (docs/mscape-pilot/arrays.md),
 * with `setItem`, `shift`, `sum`, `vector`, `optionIndex` and `optionAt`, and the bit functions `randomBits`, `mutate`,
 * `hamming`, `binary` and `crossover`, which are new. Left out, as
 * decided in docs/metamodel-review.md: `withinBoundaries`, whose only input is
 * an array of four bounds, and `boundary2D`,
 * the only function with two outputs (R11). The other departures from the
 * original are listed under "Ambiguities" in that document: `not` takes a
 * boolean, `randomState` yields an option of its input state, the math
 * library's duplicate `pow` is left out, and `original`'s unnamed input is
 * called `value`.
 *
 * The constants are the attributes `true`, `false`, `zero` and `unit` of the
 * original's context. `zero` and `unit` are numeric, so they take the type of
 * where they are used. The untyped `path` and `self` are unused and left out.
 */
export const coreLibrary: Library = {
  label: 'Core Functions',
  constants: {
    true: { type: 'boolean', value: true, label: 'True' },
    false: { type: 'boolean', value: false, label: 'False' },
    zero: { type: 'numeric', value: 0, label: 'Zero', description: 'The value 0.' },
    unit: { type: 'numeric', value: 1, label: 'Unit', description: 'The unit value, e.g. 1.' },
  },
  subs: {
    operators: {
      label: 'Operators',
      subs: {
        logicalOperators: {
          label: 'Logical Operators',
          description:
            'Logical operators allow comparison between values. They are typically used in Query terms but may be used in Evaluate actions as well.',
          functions: {
            not: {
              label: 'Not',
              symbol: '!',
              inputs: {
                arg0: { type: 'boolean', label: 'Argument 0' },
              },
              output: { type: 'boolean' },
            },
            and: {
              label: 'And',
              description:
                'Whether every input is true. Not in the original library, where conditions were joined only as flows, by the logic act of the same name.',
              symbol: '&&',
              inputs: {
                arg0: { type: 'boolean', label: 'Argument 0' },
                arg1: { type: 'boolean', label: 'Argument 1' },
                arg2: { type: 'boolean', label: 'Argument 2', optional: true },
                arg3: { type: 'boolean', label: 'Argument 3', optional: true },
              },
              output: { type: 'boolean' },
            },
            or: {
              label: 'Or',
              description:
                'Whether any input is true. Not in the original library, where conditions were joined only as flows, by the logic act of the same name.',
              symbol: '||',
              inputs: {
                arg0: { type: 'boolean', label: 'Argument 0' },
                arg1: { type: 'boolean', label: 'Argument 1' },
                arg2: { type: 'boolean', label: 'Argument 2', optional: true },
                arg3: { type: 'boolean', label: 'Argument 3', optional: true },
              },
              output: { type: 'boolean' },
            },
            choose: {
              label: 'Choose',
              description:
                'The second input if the first is true, otherwise the third. Only the input chosen is worked out. Not in the original library, where a value that depends on a condition was set by two gated flows.',
              inputs: {
                condition: { type: 'boolean', label: 'Condition' },
                then: {
                  type: 'generic',
                  label: 'Then',
                  description: 'The value if the condition is true.',
                },
                otherwise: {
                  type: 'generic',
                  label: 'Otherwise',
                  description: 'The value if the condition is false.',
                },
              },
              output: { type: 'generic', label: 'Value' },
            },
            equal: {
              label: 'Equal',
              symbol: '==',
              inputs: {
                arg0: { type: 'generic', label: 'Argument 0' },
                arg1: { type: 'generic', label: 'Argument 1' },
              },
              output: { type: 'boolean' },
            },
            identical: {
              label: 'Identical',
              symbol: '==',
              inputs: {
                arg0: { type: 'generic', label: 'Argument 0' },
                arg1: { type: 'generic', label: 'Argument 1' },
              },
              output: { type: 'boolean' },
            },
            greater: {
              label: 'Greater',
              symbol: '>',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'boolean' },
            },
            lesser: {
              label: 'Lesser',
              symbol: '<',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'boolean' },
            },
            greaterorEqual: {
              label: 'Greater or Equal',
              symbol: '>=',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'boolean' },
            },
            lesserorEqual: {
              label: 'Lesser or Equal',
              symbol: '<=',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'boolean' },
            },
            true: {
              label: 'True',
              symbol: 'true',
              output: { type: 'boolean' },
            },
            false: {
              label: 'False',
              symbol: 'false',
              output: { type: 'boolean' },
            },
            identity: {
              label: 'Identity',
              inputs: {
                arg0: { type: 'generic', label: 'Argument 0' },
              },
              output: { type: 'boolean' },
            },
            different: {
              label: 'Different',
              symbol: '!=',
              inputs: {
                argument0: { type: 'generic', label: 'Argument 0' },
                argument1: { type: 'generic', label: 'Argument 1' },
              },
              output: { type: 'boolean' },
            },
          },
        },
        numericOperators: {
          label: 'Numeric Operators',
          description: 'Numeric operators support all of the basic operators used in evaluations.',
          functions: {
            neg: {
              label: 'Negative Value',
              description:
                'The number with its sign changed, or the 2D vector pointing the other way.',
              symbol: '-',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
              },
              output: { type: 'numeric' },
              ofVector2D: {
                label: 'Negative Value',
                description: 'The 2D vector as long, pointing the other way.',
                inputs: {
                  arg0: { type: 'vector2D', label: 'Vector' },
                },
                output: { type: 'vector2D', label: 'Result' },
              },
            },
            add: {
              label: 'Add',
              description: 'The sum of two numbers, or of two 2D vectors.',
              symbol: '+',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'numeric' },
              ofVector2D: {
                label: 'Add',
                description: 'The sum of two 2D vectors.',
                inputs: {
                  arg0: { type: 'vector2D', label: 'Argument 0' },
                  arg1: { type: 'vector2D', label: 'Argument 1' },
                },
                output: { type: 'vector2D', label: 'Result' },
              },
            },
            sub: {
              label: 'Subtract',
              description:
                'The first number less the second, or the first 2D vector less the second.',
              symbol: '-',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'numeric' },
              ofVector2D: {
                label: 'Subtract',
                description: 'The first 2D vector less the second.',
                inputs: {
                  arg0: { type: 'vector2D', label: 'Argument 0' },
                  arg1: { type: 'vector2D', label: 'Argument 1' },
                },
                output: { type: 'vector2D', label: 'Result' },
              },
            },
            mul: {
              label: 'Multiply',
              description: 'The product of two numbers, or a 2D vector scaled by a number.',
              symbol: '*',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'numeric' },
              ofVector2D: {
                label: 'Multiply',
                description:
                  'The 2D vector scaled by the number: as long times the number, the same way (the other way if the number is negative).',
                inputs: {
                  arg0: { type: 'vector2D', label: 'Vector' },
                  arg1: { type: 'numeric', label: 'By' },
                },
                output: { type: 'vector2D', label: 'Result' },
              },
            },
            div: {
              label: 'Divide',
              symbol: '/',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'numeric' },
            },
            pow: {
              label: 'Power',
              symbol: '^',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'numeric' },
            },
            mod: {
              label: 'Modulo',
              symbol: '%',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
                arg1: { type: 'numeric', label: 'Argument 1' },
              },
              output: { type: 'numeric' },
            },
            increment: {
              label: 'Increment',
              description:
                'Incremented numeric value by 1 unit. Not transformative of initial value like C!',
              symbol: '++',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
              },
              output: { type: 'numeric' },
            },
            decrement: {
              label: 'Decrement',
              description: 'Decrement numeric value by 1 unit.',
              symbol: '--',
              inputs: {
                arg0: { type: 'numeric', label: 'Argument 0' },
              },
              output: { type: 'numeric' },
            },
            unit: {
              label: 'Unit Value',
              description: 'The value of one common unit, e.g. 1.',
              symbol: '1',
              output: { type: 'numeric' },
            },
            zero: {
              label: 'Zero Value',
              description: 'The value of no units, e.g. zero.',
              symbol: '0',
              output: { type: 'numeric' },
            },
            original: {
              label: 'Original Value',
              description: 'The original value, e.g. the value for the value client at time 0.',
              symbol: '0',
              inputs: {
                value: {
                  type: 'numeric',
                  description:
                    'Simply return the value itself. This is useful for some limited cases where atrrbitues cannot be used directly.',
                },
              },
              output: { type: 'numeric' },
            },
          },
        },
      },
    },
    aggregates: {
      label: 'Aggregates',
      description:
        'Aggregates reduce over the agents a select takes. An evaluate whose function is an aggregate names, as its selection, the select whose agents it reduces; its inputs are worked out on each of them, and it gives one value, used outside that selection. Not in the original library, where models counted by setting an attribute once for each agent a selection passed.',
      functions: {
        count: {
          label: 'Count',
          description: 'How many agents the selection takes.',
          aggregate: true,
          output: { type: 'integer', label: 'Count' },
        },
        sum: {
          label: 'Sum',
          description:
            'The total of the input over the agents the selection takes: 0 if it takes none. Given a vector, the total of its items. Given a 2D vector, the sum of the 2D vectors.',
          aggregate: true,
          inputs: { value: { type: 'numeric', label: 'Value' } },
          output: { type: 'numeric', label: 'Sum' },
          ofVector: {
            label: 'Sum',
            description: 'The total of the items of a vector of numbers.',
            inputs: { list: { type: 'vector', label: 'List', description: 'The vector.' } },
            output: { type: 'numeric', label: 'Sum', description: 'The total of the items.' },
          },
          ofVector2D: {
            label: 'Sum',
            description:
              'The sum of the 2D vector over the agents the selection takes: the vector of length 0 if it takes none.',
            aggregate: true,
            inputs: { value: { type: 'vector2D', label: 'Value' } },
            output: { type: 'vector2D', label: 'Sum' },
          },
        },
        mean: {
          label: 'Mean',
          description:
            'The mean of the input over the agents the selection takes: 0 if it takes none. Given a 2D vector, the mean of the 2D vectors.',
          aggregate: true,
          inputs: { value: { type: 'numeric', label: 'Value' } },
          output: { type: 'real', label: 'Mean' },
          ofVector2D: {
            label: 'Mean',
            description:
              'The mean of the 2D vector over the agents the selection takes: the vector of length 0 if it takes none.',
            aggregate: true,
            inputs: { value: { type: 'vector2D', label: 'Value' } },
            output: { type: 'vector2D', label: 'Mean' },
          },
        },
        minimum: {
          label: 'Minimum',
          description:
            'The least value of the input among the agents the selection takes: +∞ if it takes none.',
          aggregate: true,
          inputs: { value: { type: 'numeric', label: 'Value' } },
          output: { type: 'numeric', label: 'Minimum' },
        },
        maximum: {
          label: 'Maximum',
          description:
            'The greatest value of the input among the agents the selection takes: −∞ if it takes none.',
          aggregate: true,
          inputs: { value: { type: 'numeric', label: 'Value' } },
          output: { type: 'numeric', label: 'Maximum' },
        },
        any: {
          label: 'Any',
          description:
            'Whether the input is true of any agent the selection takes; without an input, whether it takes any.',
          aggregate: true,
          inputs: { condition: { type: 'boolean', label: 'Condition', optional: true } },
          output: { type: 'boolean', label: 'Any' },
        },
      },
    },
    spatial: {
      label: 'Spatial',
      description:
        'Spatial functions provide the core functionality for Agent Models. Spatial functions are polymorphic, which basically means that they don\'t care what space they are operating on as long as that space is suitable for them. Spatial functions are designed to collaborate with one another. For example, by intersecting the "Neighbor", "Available" and "Toward" functions, we can design a rule that causes the agent to move to the next neighboring cell that get\'s it closer to some target agent. See the function details for more information.',
      functions: {
        within: {
          label: 'Within',
          description:
            'Represents a limit to the distance of a spatial search. When used in combination with other spatial functions such as "nearest" requires that all agents or locations must be within the distance specified by the input value.',
          inputs: {
            distance: { type: 'numeric', label: 'Distance' },
          },
          output: { type: 'boolean' },
        },
        withinExtents: {
          label: 'Within Extents',
          description:
            'Represents the locations, or the agents, that are at most the first input\'s distance from the source agent along X and the second\'s along Y: a region with an extent of its own along each dimension, centred on the source agent, rather than the one distance of "within". On a periodic space distances are measured the shorter way round, so an extent of half the width or more along X takes in every column. Defined for grids and continuous spaces. Not in the original library, whose "within 2D boundary" (withinBoundaries) tests fixed bounds, not distances from the source agent, and stops at the edges of a periodic space.',
          inputs: {
            x: { type: 'numeric', label: 'Extent along X' },
            y: { type: 'numeric', label: 'Extent along Y' },
          },
          output: { type: 'boolean' },
        },
        lineOfSight: {
          label: 'Line Of Sight',
          description:
            'Represents the locations that can be seen from the source agent along each direction of the grid\'s neighborhood (the four lattice directions of a von Neumann grid, the eight of a Moore grid), up to the distance specified by the input value, with wrapping at the edges of a periodic grid. Used with "include self" and "maximize", it finds the best location in sight. Not in the original library: added for Sugarscape vision (Epstein and Axtell, 1996). In a space that is not a grid it means the same as "within".',
          inputs: {
            distance: { type: 'numeric', label: 'Distance' },
          },
          output: { type: 'boolean' },
        },
        neighbor: {
          label: 'Neighbor',
          description:
            "Represents any agents that are nearest neighbors to the agent, that is nominally of distance 1. This function is only relevant in discrete spaces -- grids and networks -- where there are immediate neighboring cells as defined by the geometry of the selection's space.",
          output: { type: 'boolean' },
        },
        here: {
          label: 'Here',
          description:
            "Represents the location of the searching agent. For example, if a selection is defined for an agent cell, and that selection's selection's agent is an occupant of a cell, the cell that the agent is occupying will be used.",
          output: { type: 'boolean' },
        },
        available: {
          label: 'Available',
          description:
            'Represents cells which are not currently occupied. This function is only relevant for grids which are not multi-occupant.',
          output: { type: 'boolean' },
        },
        distance: {
          label: 'Distance',
          description:
            'The distance between the source agent and an agent represented by this selection. If more than one agent is represented by the other functions in the selection, this function will the distance to an arbitrary (randomly selected) agent as defined by those other functions.',
          output: { type: 'real', label: 'Distance Between Agents' },
        },
        displacement: {
          label: 'Displacement',
          description:
            'The 2D vector from the source agent to the agent this selection takes, in a continuous space: the shorter way round on a periodic space. Its length is their distance. Not in the original library.',
          output: { type: 'vector2D', label: 'Displacement' },
        },
        locationX: {
          label: 'Location X',
          description:
            "The first coordinate of the location the source agent is at in the selection's space: its cell's column in a grid. Not in the original library: added to give grid cells a landscape defined by their position.",
          output: { type: 'integer', label: 'X' },
        },
        locationY: {
          label: 'Location Y',
          description:
            "The second coordinate of the location the source agent is at in the selection's space: its cell's row in a grid. Not in the original library.",
          output: { type: 'integer', label: 'Y' },
        },
        links: {
          label: 'Links',
          description:
            "The number of links the agent this selection stands for has in the selection's network: the nodes it links to, where its node is the agent itself, or the node it stands on. Not in the original library: added to count the links of a network.",
          output: { type: 'integer', label: 'Links' },
        },
        location2D: {
          label: 'Location 2D',
          description:
            'Represents the location of the current agent for use in subsequent selections.',
          inputs: {
            x: { type: 'real', label: 'X' },
            y: { type: 'real', label: 'Y' },
          },
          output: { type: 'boolean' },
        },
        all: {
          label: 'All',
          description:
            'Causes all agents that meet the other query terms to be included in a selection. Without this query term, a single random agent is picked out of all agents matching the query terms.',
          output: { type: 'boolean' },
        },
        nearest: {
          label: 'Nearest',
          description:
            'Takes the nearest agent (including grid cells) or location to the agent searched from, of those that meet the other query terms. If more than one is the same distance away, one of them is taken at random.',
          output: { type: 'boolean' },
        },
        minimize: {
          label: 'Minimize',
          description:
            'Takes the agent with the lowest value for the specified input, of those that meet the other query terms; one at random of those tied. For example, a select of heat cells with Neighbor, Available and Minimize of heat takes the neighbouring available cell with the lowest heat.',
          inputs: {
            value: {
              type: 'numeric',
              label: 'Value',
              description: 'The value we will minimize for.',
            },
          },
          output: { type: 'boolean' },
        },
        maximize: {
          label: 'Maximize',
          description:
            'Takes the agent with the highest value for the specified input, of those that meet the other query terms; one at random of those tied.',
          inputs: {
            value: {
              type: 'numeric',
              label: 'Value',
              description: 'The value we will maximize for.',
            },
          },
          output: { type: 'boolean' },
        },
        draw: {
          label: 'Draw',
          description:
            'Makes a selection a number of draws at random, with replacement, from the agents that meet the other query terms: each draw is any of them, so an agent drawn twice is chosen twice, and flows on to the targets once for each time it is drawn. Nothing is chosen if no agent meets the terms. Not in the original library: added for the social networks of the Retirement model (Axtell and Epstein, 1999), whose members are drawn this way, and for a number of agents that act in a period.',
          inputs: {
            count: { type: 'integer', label: 'Count' },
          },
          output: { type: 'boolean' },
        },
        sample: {
          label: 'Sample',
          description:
            'Makes a selection a number of different agents chosen at random, without replacement, from the agents that meet the other query terms, in the order they are chosen; all of them if there are no more than the number. Not in the original library: the companion of "draw".',
          inputs: {
            count: { type: 'integer', label: 'Count' },
          },
          output: { type: 'boolean' },
        },
        includeSelf: {
          label: 'Include Self',
          description:
            "Specifies whether the agent that we are searching from -- that is, the agent of the selection for this Query Action's selection -- is included in the results of the search.",
          output: { type: 'boolean' },
        },
      },
    },
    random: {
      label: 'Random',
      description:
        "Random functions are especially significant for agent models. Of particular interest are the weighted membership and random state and boolean value functions. You should be familiar with these functions so that you don't have to create more complex Action flows to accomplish the same thing.\n\nNote that we only have support for uniform distributions as of this release. We're working on a collaborative design for evaluations that allow easy mixing and matching of random functions and distributions.",
      functions: {
        randomInRange: {
          label: 'Random In Range',
          description:
            'A pseudo-random value within that numeric range specified as drawn from a uniform distribution. The minimum values are inclusive. The maximum values are inclusive for integer inputs and exclusive for Real inputs.',
          inputs: {
            min: {
              type: 'numeric',
              label: 'Minimum Value',
              description: 'The minimum value (inclusive).',
            },
            max: {
              type: 'numeric',
              label: 'Maximum Value',
              description: 'The maximum value (inclusive).',
            },
          },
          output: { type: 'numeric', label: 'Random Number', description: 'The random number.' },
        },
        randomToLimit: {
          label: 'Random To Limit',
          description:
            'A pseudo-random value between zero and the value specified by the (non-zero) input and drawn from a uniform range. That value is inclusive for Integers and exclusive for Reals. (Note that as with the random in range function in the context of real numbers the distinction between an exclusive and inclusive limit is essentially meaningless.)',
          inputs: {
            max: {
              type: 'numeric',
              label: 'Maximum Value',
              description: 'The maximum value (inclusive).',
            },
          },
          output: { type: 'numeric', label: 'Random Number', description: 'The result.' },
        },
        randomUnit: {
          label: 'Random Unit',
          description:
            'A pseudo-random Real value between 0 and 1 drawn from a uniform distribution. (The distinction between inclusive and exclusive range is essentially meaningless in this context and we can assume that the result will never be greater or equal to 1.)',
          output: { type: 'real', label: 'Random Value' },
        },
        randomIs: {
          label: 'Random Boolean',
          description: 'A value that is randomly true or false, i.e. a fair coin toss.',
          output: { type: 'boolean' },
        },
        randomMember: {
          label: 'Random Member',
          description: 'A random item of a vector, each item equally likely.',
          inputs: {
            list: { type: 'vector', label: 'List', description: 'The vector to take an item of.' },
          },
          output: { type: 'element', label: 'Member', description: 'The item at a random index.' },
        },
        randomWeighted: {
          label: 'Random Weighted',
          description:
            'An index drawn in proportion to the weights: with weights {.1,.2,.7} the index 0 has 10% probability, 1 has 20% and 2 has 70%. The weights need not add up to 1: they are taken as shares of their total. When every weight is 0, the last index. Use it with Item to return a biased result from another vector. (In the original library the weights had to sum to 1.0.)',
          inputs: {
            weights: {
              type: 'vector',
              label: 'Weights',
              description: 'The weight of each index, none negative.',
            },
          },
          output: {
            type: 'integer',
            label: 'Result',
            description: 'An index from 0 to the length of the weights less one.',
          },
        },
        randomState: {
          label: 'Random State',
          description: 'A random specified value (option) from the specified state.',
          inputs: {
            strategyEnum: {
              type: 'generic',
              label: 'Strategy Enum',
              description: 'The state to select items from. All items are included.',
            },
          },
          output: {
            type: 'generic',
            label: 'Selected Strategy',
            description: 'The resulting option.',
          },
        },
      },
    },
    graphic: {
      label: 'Graphic',
      description:
        'Graphic functions are combined within Style Evaluate Actions to determine how to draw an agent within a visualization. One nice aspect of this approach is that the same style definition can be used in multiple places without changing any code. For example, the same style could be used to draw an agent on a two-dimensional grid within Escape, a three-dimensional shape within Escape, a Java Swing based visualization in Ascape, and an XML configured visualizaiton in Repast Simphony.\n\nTo define a graphic style for an agent, design a flow in which you create Evaluate Actions for color and shape, and then create an Evaluate Action with the graphic fill or outline function as a target of these.',
      functions: {
        shapeOval: {
          label: 'Shape Oval',
          description: 'Draw a generic oval.',
        },
        shapeRectangle: {
          label: 'Shape Rectangle',
          description: 'Draws a rectangular shape.',
        },
        shapeArrow: {
          label: 'Shape Arrow',
          description:
            'Draws the agent as an arrow pointing along its heading, in a continuous space. Not in the original library.',
        },
        shapeInset: {
          label: 'Shape Inset',
          description:
            'Shrinks the current shape by the input amount. (The overall scale is currently unspecified, but in most implementations should be 20.)',
          inputs: {
            value: {
              type: 'integer',
              label: 'Value',
              description: 'Number of nominal pixels to inset.',
            },
          },
        },
        shapeMarker: {
          label: 'Shape Marker',
          description:
            'Draw a marker, that is a graphical indicator that can be used to add an additional que about the object state. For example, in a two-dimensional graphics representation this might be a small shape drawn inset at the corner of the larger shape.',
        },
        shapeMarker2: {
          label: 'Shape Marker 2',
          description:
            'Represents a marker placed in a different location from the other shape markers.',
        },
        shapeMarker3: {
          label: 'Shape Marker 3',
          description:
            'Represents a marker placed in a different location from the other shape markers.',
        },
        colorRGB: {
          label: 'Color RGB',
          description:
            'A color specified by the three inputs for Red, Green and Blue color components. Those inputs are expected to be in the range 0..1.',
          inputs: {
            red: { type: 'real', label: 'Red Component', description: 'A value from 0.0 to 1.0.' },
            green: {
              type: 'real',
              label: 'Green Component',
              description: 'A value from 0.0 to 1.0.',
            },
            blue: {
              type: 'real',
              label: 'Blue Component',
              description: 'A value from 0.0 to 1.0.',
            },
          },
        },
        colorHue: {
          label: 'Color Hue',
          description:
            'A fully saturated color whose hue goes once round the color wheel for each whole turn of the angle: red at 0, green a third of a turn on and blue two thirds. Colors an agent by its heading. Not in the original library.',
          inputs: {
            angle: { type: 'real', label: 'Angle', description: 'An angle, in radians.' },
          },
        },
        colorRed: {
          label: 'Color Red',
          description: 'The color red.',
        },
        colorYellow: {
          label: 'Color Yellow',
          description: 'The color yellow.',
        },
        colorBlue: {
          label: 'Color Blue',
          description: 'The color blue.',
        },
        colorOrange: {
          label: 'Color Orange',
          description: 'The color orange.',
        },
        colorGreen: {
          label: 'Color Green',
          description: 'The color green.',
        },
        colorPurple: {
          label: 'Color Purple',
          description: 'The color purple.',
        },
        colorBlack: {
          label: 'Color Black',
          description: 'The color black.',
        },
        colorWhite: {
          label: 'Color White',
          description: 'The color white.',
        },
        colorGray: {
          label: 'Color Gray',
          description: 'The color gray.',
        },
        graphicOutline: {
          label: 'Graphic Outline',
          description:
            'Draws an outline of the last evaluated shape, using the last specified color or the default color (usually black) if none has been specified.',
        },
        graphicFill: {
          label: 'Graphic Fill',
          description:
            'Fills the last evaluated shape with the last specified color or the default color (usually black) if none has been specified.',
        },
      },
    },
    time: {
      label: 'Time',
      description: 'Time functions return values related to model execution time.',
      functions: {
        timeNow: {
          label: 'Now',
          description:
            "The current period, that is the number of iterations that the model has gone through, or in the case of models with callibrarted time, the number of iterations added to the model's nominal start time.",
          output: { type: 'integer', label: 'Period', description: 'The current period.' },
        },
      },
    },
    math: {
      label: 'Math',
      description:
        "The math functions use the extremely well specified and tested routines form the Java Math library. (Because of copyright restrictions, we aren't able to include the exact definitions here. Click on the links to get more details on each function.)",
      functions: {
        sin: {
          label: 'Sine',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        cos: {
          label: 'Cosine',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        tan: {
          label: 'Tangent',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        asin: {
          label: 'Arc Sine',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        acos: {
          label: 'Arc Cosine',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        atan: {
          label: 'Arc Tangent',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        toRadians: {
          label: 'Convert Degree to Radians',
          inputs: {
            angdeg: { type: 'real', label: 'Angdeg' },
          },
          output: { type: 'real', label: 'Result' },
        },
        toDegrees: {
          label: 'Convert Radians to Degrees',
          inputs: {
            angrad: { type: 'real', label: 'Angrad' },
          },
          output: { type: 'real', label: 'Result' },
        },
        exp: {
          label: 'Exp',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        log: {
          label: 'Log',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        log10: {
          label: 'Log b10',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        squareRoot: {
          label: 'Square Root',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        cbrt: {
          label: 'Cube Root',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        IEEEremainder: {
          label: 'Remainder',
          inputs: {
            f1: { type: 'real', label: 'F1' },
            f2: { type: 'real', label: 'F2' },
          },
          output: { type: 'real', label: 'Result' },
        },
        ceil: {
          label: 'Ceiling',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        floor: {
          label: 'Floor',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        rint: {
          label: 'Rount',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        atan2: {
          label: 'Arc Tangent Rectangular',
          inputs: {
            y: { type: 'real', label: 'Y' },
            x: { type: 'real', label: 'X' },
          },
          output: { type: 'real', label: 'Result' },
        },
        abs: {
          label: 'Absolute Value',
          inputs: {
            a: { type: 'real', label: 'A' },
          },
          output: { type: 'real', label: 'Result' },
        },
        max: {
          label: 'Maximum',
          inputs: {
            a: { type: 'real', label: 'A' },
            b: { type: 'real', label: 'B' },
          },
          output: { type: 'real', label: 'Result' },
        },
        min: {
          label: 'Minimum',
          inputs: {
            a: { type: 'real', label: 'A' },
            b: { type: 'real', label: 'B' },
          },
          output: { type: 'real', label: 'Result' },
        },
        ulp: {
          label: 'ULP',
          inputs: {
            d: { type: 'real', label: 'D' },
          },
          output: { type: 'real', label: 'Result' },
        },
        signum: {
          label: 'Sign',
          inputs: {
            d: { type: 'real', label: 'D' },
          },
          output: { type: 'real', label: 'Result' },
        },
        sinh: {
          label: 'Hyperbolic Sine',
          inputs: {
            x: { type: 'real', label: 'X' },
          },
          output: { type: 'real', label: 'Result' },
        },
        cosh: {
          label: 'Hyperbolic Cosine',
          inputs: {
            x: { type: 'real', label: 'X' },
          },
          output: { type: 'real', label: 'Result' },
        },
        tanh: {
          label: 'Hyperbolic Tan',
          inputs: {
            x: { type: 'real', label: 'X' },
          },
          output: { type: 'real', label: 'Result' },
        },
        hypotuneuse: {
          label: 'Hypotuneuse',
          inputs: {
            x: { type: 'real', label: 'X' },
            y: { type: 'real', label: 'Y' },
          },
          output: { type: 'real', label: 'Result' },
        },
        expm1: {
          label: 'Expm1',
          inputs: {
            x: { type: 'real', label: 'X' },
          },
          output: { type: 'real', label: 'Result' },
        },
        log1p: {
          label: 'Log1p',
          inputs: {
            x: { type: 'real', label: 'X' },
          },
          output: { type: 'real', label: 'Result' },
        },
      },
    },
    vectors2D: {
      label: '2D Vectors',
      description:
        'Functions of 2D vectors: values with an x and a y, such as a velocity, a displacement or a force in a continuous space. Add, Subtract and Multiply, and the aggregates Sum and Mean, take them too. A 2D vector is not a vector of the list functions, which is a list of items. Not in the original library.',
      functions: {
        vector2D: {
          label: 'Vector 2D',
          description: 'The 2D vector with the x and y given.',
          inputs: {
            x: { type: 'real', label: 'X' },
            y: { type: 'real', label: 'Y' },
          },
          output: { type: 'vector2D', label: 'Vector' },
        },
        vectorX: {
          label: 'Vector X',
          description: 'The x of a 2D vector: how far along the first axis it goes.',
          inputs: { vector: { type: 'vector2D', label: 'Vector' } },
          output: { type: 'real', label: 'X' },
        },
        vectorY: {
          label: 'Vector Y',
          description: 'The y of a 2D vector: how far along the second axis it goes.',
          inputs: { vector: { type: 'vector2D', label: 'Vector' } },
          output: { type: 'real', label: 'Y' },
        },
        magnitude: {
          label: 'Magnitude',
          description: 'The length of a 2D vector.',
          inputs: { vector: { type: 'vector2D', label: 'Vector' } },
          output: { type: 'real', label: 'Length' },
        },
        angle: {
          label: 'Angle',
          description:
            'The heading a 2D vector points along, in radians from −π to π, as Atan2 gives it: 0 is along the first axis. 0 for the vector of length 0.',
          inputs: { vector: { type: 'vector2D', label: 'Vector' } },
          output: { type: 'real', label: 'Heading' },
        },
        along: {
          label: 'Along',
          description: 'The 2D vector of the length given, pointing along the heading given.',
          inputs: {
            heading: { type: 'real', label: 'Heading', description: 'In radians.' },
            length: { type: 'real', label: 'Length' },
          },
          output: { type: 'vector2D', label: 'Vector' },
        },
        turnToward: {
          label: 'Turn Toward',
          description:
            'The heading turned toward the target heading the shorter way round, by at most the limit: the target, if it is no further than the limit. In radians, from −π to π.',
          inputs: {
            heading: { type: 'real', label: 'Heading', description: 'In radians.' },
            target: { type: 'real', label: 'Target', description: 'In radians.' },
            limit: { type: 'real', label: 'Limit', description: 'The largest turn, in radians.' },
          },
          output: { type: 'real', label: 'Heading' },
        },
      },
    },
    list: {
      label: 'List',
      description:
        'List functions are used for working with vectors: attributes with a size, which hold that many items. A vector is a value: these functions give a new vector, and a set act puts it in the attribute. A function of single values (such as add or exp) may also be given vectors, and then gives the vector of its result for each item; the vectors must have as many items.',
      functions: {
        item: {
          label: 'Item',
          description:
            'The item at the index in the vector, counting from 0. Typically the items are integers or reals.',
          inputs: {
            list: { type: 'vector', label: 'List', description: 'The vector.' },
            index: { type: 'integer', label: 'Index', description: 'Which item, from 0.' },
          },
          output: { type: 'element', label: 'Member', description: 'The item.' },
        },
        length: {
          label: 'Length',
          description: 'The number of items in the vector.',
          inputs: { list: { type: 'vector', label: 'List', description: 'The vector.' } },
          output: { type: 'integer', label: 'Value', description: 'The number of items.' },
        },
        setItem: {
          label: 'Set Item',
          description:
            'The vector with the item at the index replaced. The vector given is not changed: set an attribute to the result.',
          inputs: {
            list: { type: 'vector', label: 'List', description: 'The vector.' },
            index: { type: 'integer', label: 'Index', description: 'Which item, from 0.' },
            value: { type: 'generic', label: 'Value', description: 'The new item.' },
          },
          output: { type: 'vector', label: 'Result', description: 'The new vector.' },
        },
        shift: {
          label: 'Shift',
          description:
            'The vector without its first item and with the value added at the end: a memory of the latest values, the oldest forgotten.',
          inputs: {
            list: { type: 'vector', label: 'List', description: 'The vector.' },
            value: { type: 'generic', label: 'Value', description: 'The item to add.' },
          },
          output: { type: 'vector', label: 'Result', description: 'The new vector.' },
        },
        randomBits: {
          label: 'Random Bits',
          description:
            'A vector like the one given, each item 0 or 1 at random with equal chance: the start of a chromosome.',
          inputs: {
            list: { type: 'vector', label: 'List', description: 'The vector to be like.' },
          },
          output: { type: 'vector', label: 'Result', description: 'The random bits.' },
        },
        mutate: {
          label: 'Mutate',
          description:
            'The vector of bits with each item flipped, 0 to 1 or 1 to 0, with the chance given, independently.',
          inputs: {
            list: { type: 'vector', label: 'List', description: 'The bits.' },
            probability: {
              type: 'real',
              label: 'Probability',
              description: 'The chance that each item flips.',
            },
          },
          output: { type: 'vector', label: 'Result', description: 'The mutated bits.' },
        },
        binary: {
          label: 'Binary',
          description:
            'The whole number that some bits of a vector make: the count of bits from the start, the first the least significant. Use it to read a field of a chromosome.',
          inputs: {
            list: { type: 'vector', label: 'List', description: 'The bits.' },
            start: {
              type: 'integer',
              label: 'Start',
              description: 'The first bit, counting from 0.',
            },
            count: { type: 'integer', label: 'Count', description: 'How many bits.' },
          },
          output: { type: 'integer', label: 'Value', description: 'The number the bits make.' },
        },
        hamming: {
          label: 'Hamming Distance',
          description:
            'The share of places in which two bit strings differ: 0 for the same, 1 for opposites.',
          inputs: {
            list: { type: 'vector', label: 'List', description: 'One bit string.' },
            other: {
              type: 'vector',
              label: 'Other',
              description: 'The other, of as many bits.',
            },
          },
          output: { type: 'real', label: 'Distance', description: 'The share that differ.' },
        },
        crossover: {
          label: 'Crossover',
          description:
            'The vector with its first items, as many as the locus, taken from the other: one half of a crossover. The other half is the same with the two given the other way round.',
          inputs: {
            list: {
              type: 'vector',
              label: 'List',
              description: 'The vector that keeps its later items.',
            },
            other: {
              type: 'vector',
              label: 'Other',
              description: 'The vector the first items come from, of as many.',
            },
            locus: {
              type: 'integer',
              label: 'Locus',
              description: 'How many items come from the other, from none to all.',
            },
          },
          output: { type: 'vector', label: 'Result', description: 'The crossed vector.' },
        },
        optionIndex: {
          label: 'Option Index',
          description:
            "The place of the state attribute's current option among its options, counting from 0: the first option is 0. Use it to take the item of a vector that belongs to an option.",
          inputs: {
            state: { type: 'generic', label: 'State', description: 'The state attribute.' },
          },
          output: { type: 'integer', label: 'Index', description: 'The place of the option.' },
        },
        optionAt: {
          label: 'Option At',
          description:
            'The option of a state attribute at a place among its options, counting from 0: the reverse of Option Index. Use it to set a state attribute to the option an index (a weighted draw, say) gives.',
          inputs: {
            state: {
              type: 'generic',
              label: 'State',
              description: 'The state attribute, whose options these are.',
            },
            index: { type: 'integer', label: 'Index', description: 'The place of the option.' },
          },
          output: { type: 'same', label: 'Option', description: 'The option.' },
        },
        vector: {
          label: 'Vector',
          description: 'A vector of the values of the attributes listed, in order.',
          inputs: {
            items: {
              type: 'generic',
              multiple: true,
              label: 'Items',
              description: 'The attributes whose values are the items.',
            },
          },
          output: { type: 'vector', label: 'Result', description: 'The vector.' },
        },
      },
    },
    distribution: {
      label: 'Distribution',
      description:
        'One of the most common tasks in the Agent Modeling process is the creation of agents with particular states drawn from a distribution. For example, you might want to create a number of agents with wealth randomly distributed between some minimum and maximum values. The distribution functions greatly ease the process of setting up those initializations and their associated parameters.',
      functions: {
        uniformCrossDistribution: {
          label: 'Uniform Cross Distribution',
          description:
            'A random number taken from a distribution of values as defined by a cross of all values. (See Cross Distribution.) This funciton then returns a value drawn from the minimum and maximum values as determined by the current agent state. In the cross distribution, each of the values is treated independently so that an input attribute is created for every potential combination of states.',
          inputs: {
            states: {
              type: 'generic',
              label: 'States',
              description:
                'The list of states to factor into the distribution. This is a multi-argument, which means that you can specify any number of attributes as arguments.',
              multiple: true,
            },
            minimum: {
              type: 'real',
              label: 'Minimum',
              description:
                "The set of attributes that will determine the minimum value of the function result based on the current state of the agent. Note that this list is automatically created and maintained. These values don't need to be and should not be manually edited.",
              multiple: true,
            },
            maximum: {
              type: 'real',
              label: 'Maximum',
              description:
                "The set of attributes that will determine the maximum value of the function result based on the current state of the agent. Note that this list is automatically created and maintained. These values don't need to be and should not be manually edited.",
              multiple: true,
            },
          },
          output: {
            type: 'real',
            label: 'Result',
            description:
              'The resulting random number based on the current agent state and the input parameters.',
          },
        },
        uniformAdditiveDistribution: {
          label: 'Uniform Additive Distribution',
          description:
            'A random number taken from a distribution of values in which each of the minimum and maximum values are added to determine a total minimum and maximum value. (See Additive Distribution.) In the additive distribution, each of the values is treated as dependent on the others so that an input attribute is only created for each seperate state.',
          inputs: {
            states: {
              type: 'generic',
              label: 'States',
              description:
                'The list of states to factor into the distribution. This is a multi-argument, which means that you can specify any number of attributes as arguments.',
              multiple: true,
            },
            minimum: {
              type: 'real',
              label: 'Minimum',
              description:
                "The set of attributes that will determine the minimum value of the function result based on the current state of the agent. Note that this list is automatically created and maintained. These values don't need to be and should not be manually edited.",
              multiple: true,
            },
            maximum: {
              type: 'real',
              label: 'Maximum',
              description:
                "The set of attributes that will determine the maximum value of the function result based on the current state of the agent. Note that this list is automatically created and maintained. These values don't need to be and should not be manually edited.",
              multiple: true,
            },
          },
          output: {
            type: 'real',
            label: 'Result',
            description:
              'The resulting random number based on the current agent state and the input parameters.',
          },
        },
        crossDistribution: {
          label: 'Cross Distribution',
          description:
            'A value taken from a set of (auto-generated) attributes based on the value of each state included. For example, if the multi-values included a state X with values A and B and a state Y with values I and II, this distribution would create separate input attributes for AI, AII, BI and BII. Then for an agent with States A and II this function would return the value specified by the AII input attribute.',
          inputs: {
            states: {
              type: 'generic',
              label: 'States',
              description:
                'The list of states to factor into the distribution. This is a multi-argument, which means that you can specify any number of attributes as arguments.',
              multiple: true,
            },
            value: {
              type: 'real',
              label: 'Value',
              description:
                "The set of attributes that when multiplied against each other will determine the value of the function result based on the current state of the agent. Note that this list is automatically created and maintained. These values don't need to be and should not be manually edited.",
              multiple: true,
            },
          },
          output: {
            type: 'real',
            label: 'Result',
            description:
              'The resulting value based on the current agent state and the input parameters.',
          },
        },
        additiveDistribution: {
          label: 'Additive Distribution',
          description:
            'A value taken from a set of (auto-generated) attributes based on the combined values of the states provided. For example, if the multi-values included a state X with values A and B and a state Y with values I and II, this distribution would create input attributes for A, B, I and II. Those values would then be added together, so that for an Agent with state A and II this function would return A + II.',
          inputs: {
            states: {
              type: 'generic',
              label: 'States',
              description:
                'The states to include in the distribution. This is a multi-argument, which means that you can specify any number of attributes as arguments.',
              multiple: true,
            },
            factor: {
              type: 'real',
              label: 'Factor',
              description:
                "The set of attributes that when combined with each other determine the value of the function result based on the current state of the agent. Note that this list is automatically created and maintained. These values don't need to be and should not be manually edited.",
              multiple: true,
            },
          },
          output: {
            type: 'real',
            label: 'Result',
            description:
              'The resulting value based on the current agent state and the input parameters.',
          },
        },
      },
    },
  },
};
