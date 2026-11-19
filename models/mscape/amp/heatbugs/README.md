# Heatbugs (AMP) (Eclipse AMP examples)

From `Heatbugs.metaabm` of the Eclipse Agent Modeling Platform example models. 100 heat bugs on a
100 x 100 bounded Moore grid. Heat diffuses over the grid and evaporates; each bug adds its heat to the
cell it is on and moves to the free neighbouring cell that is hottest, if its cell is colder than its
ideal temperature, or coldest otherwise. Unhappiness is how far a bug's cell is from its ideal.

- Authors and citation: the sources state none, so `provenance` has neither.
- Licence: EPL-2.0.
- Copyright: the `.metaabm` has no `description` or copyright statement; the fallback "Copyright (c)
  Metascape LLC and others, made available under the Eclipse Public License" is used.

## Where the model comes from

The model is `Heatbugs.metaabm`, translated into mscape models
(`Heatbugs.mscape.json`) and run by the mscape metamodel's interpreter. The `.metaabm` files, `.apar` and `.atest` files and
the diagnostics of their translation are in `models/legacy/amp/heatbugs/`.

The original gathers the bugs' unhappiness. Its mview (`Heatbugs.mview.json`) also gathers the cells' heat, and charts both;
this only records values.
