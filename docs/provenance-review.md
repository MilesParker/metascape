# Provenance and attribution review (2026-12-15)

A review of every model's provenance: the suite files (`models/**/*.suite.json`), the coded models'
`provenance` in TypeScript, the suite READMEs, `NOTICE`, and the legacy sources they came from
(`legacy/ascape/**/About*.html`, file headers and `@author` tags, `legacy/amp/**/*.metaabm`). Citations
were checked against publisher and Brookings records.

Nothing has been changed yet. Part 1 is data to correct or add, part 2 the metamodel changes I think
are justified, part 3 the questions only the owner can answer.

## What is there now

Provenance is five free-text fields, `authors`, `citation`, `portedFrom`, `copyright` and `note`,
on the suite and on each model entry (an entry replaces the suite's fields one by one). Coded models
keep theirs in TypeScript (`defineModel({ provenance })`). Studio shows it as the Provenance block of
the About panel. The suite READMEs have more detail than Studio shows.

For most of the Brookings and Ascape models the fields are right and complete enough. The problems are
of four kinds:

- **Credit that is in the sources but not in the provenance.** The clearest case is Alan Lockard, who
  implemented the Sugarscape trade models; he is named only in a README.
- **Implementation history kept in `note` prose, unevenly.** For Norms, Retirement, the Prisoner's
  Dilemma and Boids, `note` says who wrote the Java and from whose C++. For Classes, Diffusion,
  Sugarscape, Life, Civil Violence and the Anasazi it says nothing, though the About pages do.
- **One `citation` where there are several publications.** Civil Violence, the Anasazi, Classes and
  Norms each have a working paper and a later publication, and the About pages cite the earlier one.
- **No links.** No DOIs or URLs, though most of the papers are free online (the Brookings CSED
  working papers all are).

## 1. Data to correct or add

### Missing credit

| Suite                                             | What the sources say                                                                                                                                                                                                                                                                  | Provenance now                                                                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Sugarscape (chapter IV: `GAS_IV_*`, `Spice_II_*`) | `AboutGAS_IV_*.html`: "Implemented by: Alan Lockard, The Brookings Institution". Nine trade classes (`TradeT*`, `Exchange*`, `SpiceAgent`, `NegotiatingAgent`, `CommodityStock`) carry `@author Alan Lockard, alockard@gmu.edu`. Chapters II and III: "Implemented by: Miles Parker". | Nowhere in provenance; only in `models/coded/brookings/sugarscape/README.md`.                                                                   |
| Civil Violence                                    | `AboutCVModel.html` cites the CSED working paper by **Joshua M. Epstein, John D. Steinbruner and Miles T. Parker** (No. 20, January 2001).                                                                                                                                            | `authors` is Epstein alone (right for the PNAS paper, not for the working paper the model was built for).                                       |
| Artificial Anasazi                                | `AboutLHV.html`: Java version of a C++ model by **Steven McCarroll and Miles Parker**; cites Dean, Gumerman, Epstein, Axtell, Swedlund, Parker and McCarroll (2000).                                                                                                                  | McCarroll is absent from provenance; the 2000 chapter is not cited.                                                                             |
| Emergence of Classes                              | Java version of a Pascal model by **Robert Axtell**; implemented by Miles Parker; CSED Working Paper No. 9.                                                                                                                                                                           | No implementation history; working paper not cited.                                                                                             |
| Diffusion                                         | Java version of a Pascal model by **Robert Axtell**; implemented by Miles Parker.                                                                                                                                                                                                     | No implementation history.                                                                                                                      |
| Sugarscape II–III, Life, Firms, Civil Violence    | "Implemented by: Miles Parker" (About pages; `@author` in Firms).                                                                                                                                                                                                                     | Not stated (it is for Norms, PD, Retirement and Boids).                                                                                         |
| Introductory examples (8 mscape, 8 coded)         | Each description names its originator (Conway, Schelling, Epstein and Axtell, the Swarm team, Wilensky, Epstein, Kermack and McKendrick with Watts and Strogatz, Reynolds).                                                                                                           | The mscape suite has only a `note`; the coded models have no provenance at all. Studio's Provenance block shows nothing about who devised them. |
| Heatbugs (AMP)                                    | The model is the Swarm sample application (Minar, Burkhart, Langton and Askenazi 1996). The AMP adapter is `@author mparker`.                                                                                                                                                         | `note`: "The sources name no author or publication." The introductory Heatbugs already cites Swarm.                                             |
| Traffic                                           | About text: "Traffic Model, Miles T. Parker (2002)".                                                                                                                                                                                                                                  | In `note`; `authors` is empty.                                                                                                                  |

### Citations to correct or complete

| Suite                                            | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Retirement                                       | Publisher is "Brookings Institution Press and Russell Sage Foundation"; pages 161–186. Earlier version: CSED Working Paper No. 1, May 1999.                                                                                                                                                                                                                                                                                                                                                                  |
| Diffusion                                        | Add the year, 1999 (May).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Emergence of Classes                             | Add CSED Working Paper No. 9, February 2000.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Emergence of Firms                               | The working paper is dated June 1999 (an SFI version, 99-03-019, is March 1999).                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Norms                                            | Also circulated as a Brookings working paper (1999) and SFI working paper 00-03-022.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Demographic PD (Brookings, AMP and introductory) | Earlier version: SFI working paper 97-12-094 (December 1997).                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Civil Violence                                   | Cite both: Epstein, Steinbruner and Parker (2001), CSED WP 20; Epstein (2002), PNAS.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Artificial Anasazi                               | Cite both: Dean et al. (2000) in Kohler and Gumerman (eds.), _Dynamics in Human and Primate Societies_, Oxford University Press; Axtell et al. (2002), PNAS.                                                                                                                                                                                                                                                                                                                                                 |
| StupidModel                                      | The document is dated December 2005.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| AMP `copyright`                                  | "Copyright (c) Metascape LLC and others, made available under the Eclipse Public License" is a paraphrase, not a notice from the sources. The AMP sources say "Copyright (c) 2007-2009 Metascape, LLC" (with Argonne for files derived from score); the Epidemic models say "Copyright 2009, Miles Parker. Released under Eclipse Public License. All uses should be attributed." The field is documented as "the copyright notice of that earlier implementation", so it should quote one or be left empty. |

### Links worth adding

| Reference                                                     | Link                                                                                                             |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Epstein & Axtell (1996), _Growing Artificial Societies_       | ISBN 978-0-262-55025-3 (MIT Press)                                                                               |
| Epstein (1998), Zones of cooperation, _Complexity_ 4(2)       | doi:10.1002/(SICI)1099-0526(199811/12)4:2<36::AID-CPLX9>3.0.CO;2-Z                                               |
| Epstein, Steinbruner & Parker (2001), CSED WP 20              | https://www.brookings.edu/wp-content/uploads/2016/06/cviolence.pdf                                               |
| Epstein (2002), Modeling civil violence, PNAS                 | doi:10.1073/pnas.092080199                                                                                       |
| Axtell et al. (2002), Kayenta Anasazi, PNAS                   | doi:10.1073/pnas.092080799                                                                                       |
| Axtell, Epstein & Young (2000), CSED WP 9                     | https://www.brookings.edu/wp-content/uploads/2016/06/classes.pdf                                                 |
| Young (1999), Diffusion in Social Networks                    | https://www.brookings.edu/wp-content/uploads/2016/06/diffusion.pdf                                               |
| Axtell (1999), Emergence of firms, CSED WP 3                  | https://www.brookings.edu/wp-content/uploads/2016/06/firms.pdf                                                   |
| Axtell & Epstein (1999), Retirement, CSED WP 1                | https://www.brookings.edu/wp-content/uploads/2016/06/csed_wp01.pdf                                               |
| Epstein, Learning to be thoughtless                           | https://www.brookings.edu/wp-content/uploads/2016/06/thoughtless.pdf (published DOI not confirmed)               |
| Reynolds (1987), Boids, _Computer Graphics_ 21(4)             | doi:10.1145/37402.37406                                                                                          |
| Gardner (1970), Life, _Scientific American_ 223(4)            | doi:10.1038/scientificamerican1070-120                                                                           |
| Kermack & McKendrick (1927), _Proc. R. Soc. A_ 115            | doi:10.1098/rspa.1927.0118                                                                                       |
| Schelling (1971), _J. Math. Sociology_ 1(2)                   | doi:10.1080/0022250X.1971.9989794                                                                                |
| Watts & Strogatz (1998), _Nature_ 393                         | doi:10.1038/30918                                                                                                |
| Wilensky (1997), Wolf Sheep Predation, NetLogo Models Library | http://ccl.northwestern.edu/netlogo/models/WolfSheepPredation                                                    |
| Minar et al. (1996), Swarm, SFI WP 96-06-042                  | https://ideas.repec.org/p/wop/safiwp/96-06-042.html                                                              |
| Railsback, Lytinen & Grimm (2005), StupidModel                | https://www.inf.ed.ac.uk/teaching/courses/cmgcr/StupidModelFormulation.pdf (a mirror; the original host is gone) |
| Parker (2001), What is Ascape, JASSS 4(1)                     | https://www.jasss.org/4/1/5.html (for the Ascape collections)                                                    |
| Ascape manual (Coordination Game tutorial)                    | https://ascape.sourceforge.net/manual/                                                                           |
| Legacy sources                                                | https://github.com/MilesParker/ascape, https://github.com/MilesParker/amp (already in `NOTICE`)                  |

Rado's busy beaver function (Radó 1962, _Bell System Technical Journal_ 41(3), doi:10.1002/j.1538-7305.1962.tb00480.x) is
the background of Busy Beavers if that model is the Turing-machine search its parameters suggest
(question 4).

### NOTICE

- It lists `models/coded/brookings/` and `models/coded/ascape/` as derived from BSD sources but not
  `models/mscape/brookings/` and `models/mscape/ascape/`, which carry the same `EPL-2.0 AND
BSD-3-Clause` licence because they were written from those ports.
- The `models/coded/ascape/` entry has no copyright or licence line of its own; the lines under it
  belong to the `small-world.ts` entry that follows, so the Ascape examples read as uncovered.
- It could name the Lockard trade code under Sugarscape, as it does the spatial IPD's separate notice.

## 2. Metamodel changes I think are justified

The existing fields say the right kinds of thing. Two of them are carrying more than one fact each,
which is why the data above is uneven, and the owner's wish for typed models over strings points the
same way.

**Built (2026-12-15), as suite schema version 2:** a and b, with the existing data moved over as it
was (each `citation` became one `defines` reference, each `portedFrom` one implementation). Studio's
About panel shows publications by role with DOI and links, and the earlier implementations oldest
first; Design's About tab edits both lists. c and d are not built.

**a. `references` in place of `citation`.** A list, each with the formatted citation and optional
`doi` and `url`, and a `role`: the publication that _defines_ the model, an _earlier version_ of it
(a working paper), or _background_ (Lotka–Volterra under Wolf–Sheep, Radó under Busy Beavers). Civil
Violence, the Anasazi, Classes, Norms and the PD need at least two; Studio can make the DOI or URL a
link. `citation` could stay readable as the first defining reference during the change.

**b. `lineage` in place of `portedFrom` and the history sentences in `note`.** An ordered list of
the implementations the model came through, each with who wrote it, in what (Pascal, C++, Java on
Ascape 5.6.1, MetaABM on AMP, TypeScript), and the source it names (class or file, with a link to the
legacy repository). For example Classes: Axtell, Pascal → Parker, Java, `edu.brook.classes.BargainingModelOne`
→ Metascape coded port → mscape model. It gives Lockard, McCarroll and Axtell's Pascal and C++
originals a place that is not free prose, and `note` is left for what it is best at: how this model
differs from the original.

**c. Say "written from the coded port" once.** About 80 entries repeat "Written as an mscape model
from the coded port; see the coded suite beside it." The lineage's last step (or the suite naming its
coded counterpart by ID) says it once, and Studio can link to the coded model.

**d. Provenance in the model file, or not?** Provenance lives only in the suite. The roadmap's goal
of people trading models and sending pull requests suggests a single `.mscape.json` should still say
who devised it when it travels alone. This is a design question for the owner (question 1), not a
recommendation.

What I would not add: licence per model (the suite's licence is right for every suite here),
ORCID or other identifiers for authors, or a separate bibliography file.

**Held (owner, 2026-12-15):** a "cited in" section listing later work that cites each model. Wanted,
but it needs a thorough search, so it waits.

## 3. Questions for the owner

1. **Should provenance travel in the `.mscape.json` file**, with the suite giving defaults, or stay
   suite-only?
2. **Civil Violence `authors`:** Epstein alone (the PNAS paper) or Epstein, Steinbruner and Parker (the
   working paper the Ascape model was written for)?
3. **Authors not in the sources:** Bionland, Simple, Busy Beavers, Coordination Game, Markets and
   Wiki Example name no author. Are they yours (and WikiExample from the AMP documentation's tutorial)?
4. **Busy Beavers:** is it the Turing-machine busy beaver search (so Radó 1962 is its background)?
5. **Spatial IPD:** is there a paper or talk to cite?
6. **Wolf Sheep Predation (introductory):** it takes Wilensky's NetLogo model's name. If it is written
   from the published description only, a scholarly credit is enough; if it follows the NetLogo code
   or its parameter values, note that the NetLogo model is under CC BY-NC-SA.
7. **AMP `copyright`:** quote the AMP notice ("Copyright (c) 2007-2009 Metascape, LLC") or leave the
   field empty where the model file states none?

**Introductory examples, 2026-12-15.** The suite is gone. Life, Sugarscape, Heatbugs and Demographic PD repeated
ported models and were removed. Schelling, Wolf Sheep, the small-world Epidemic and Reynolds' Boids are each a suite of
their own (`models/mscape/metascape/<model>/`), with authors and references; their coded versions were first drafts,
not ports, and were removed. The models offered first are the bundle `models/bundles/Introductory.bundle.json`.
A coded model's name and description are in its model file (`Name.coded.json`) and its provenance in its suite file, as for mscape models.

## 4. Attribution, field by field (2026-12-15)

Every place a model's credit is stated, what it should mean, and what changes. The rule behind the
table is that each fact has one place to be stated: who devised the model, who published it, who wrote
each version of it, whose copyright each version is, and under what licence the files are offered.

| Where                                         | States now                                                                                       | Should state                                                                                         | Change                                                                                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `provenance.authors`                          | Who devised the model                                                                            | The same                                                                                             | None                                                                                                                                              |
| `provenance.references`                       | Publications, oldest first, with their role                                                      | The same                                                                                             | None                                                                                                                                              |
| `provenance.lineage[]` (`platform`, `by`)     | Each earlier implementation and who wrote it                                                     | The same, and whose copyright it is                                                                  | Add `copyright` to a step: that implementation's notice, quoted from its source, or left out when none is known                                   |
| `provenance.copyright`                        | "The copyright notice of the earlier implementation": one notice, with no step to belong to      | Nothing: each notice belongs to a step                                                               | Remove; move each notice to the step its source belongs to; drop the paraphrased AMP notice                                                       |
| Suite `license`                               | The SPDX licence of the suite's files (`EPL-2.0 AND BSD-3-Clause`)                               | The same                                                                                             | None                                                                                                                                              |
| This version's copyright                      | Only `NOTICE` ("Miles Parker and contributors"), nowhere in a suite                              | The holder of the suite's own files, beside its licence                                              | Add `copyright` to the suite, beside `license`; left out, it is the project's (`NOTICE`), so that a suite offered by someone else can say its own |
| Suite `organization`                          | "Who published the models": Brookings, Ascape, Eclipse AMP, Metascape                            | The collection the suite was ported from, which is also its folder (`models/<kind>/<organization>/`) | Reword its documentation only; it is not credit, and the About panel does not show it                                                             |
| `provenance.note`                             | How this version differs, and some credit (Anasazi: the Java version adds to McCarroll's C++)    | Differences only                                                                                     | Keep the Anasazi sentence, which says what the Java version added; no credit that a field can hold                                                |
| Model and suite descriptions                  | 17 mscape descriptions cite authors or years ("Thomas Schelling's segregation model (... 1971)") | What the model does; the About panel gives the credit                                                | Take citations out of descriptions, as was done for Civil Violence                                                                                |
| READMEs                                       | 14 restate authors and citations, and drift from the suite files                                 | How the port was made and how it differs                                                             | Replace their credit paragraphs with "Provenance is in the suite file"                                                                            |
| Coded file headers                            | The legacy classes and the original copyright line                                               | The same (`NOTICE` promises it)                                                                      | None                                                                                                                                              |
| `NOTICE`                                      | Each collection's copyright and licence                                                          | The same, for every folder                                                                           | Add the mscape Brookings and Ascape folders, the `models/coded/ascape/` copyright line, and Swarm for Heatbugs once its notice is confirmed       |
| Engine `Provenance` and spec `ProvenanceText` | The same shape, declared twice                                                                   | One declaration                                                                                      | Spec depends on the engine, so spec uses the engine's type                                                                                        |

Built 2026-12-15, with the suites of Brookings and Ascape ports keeping `EPL-2.0 AND BSD-3-Clause`.
The Swarm notice is quoted from the Heatbugs application's sources.

About panel, after the change:

- Model by; publications by role; earlier implementations, each "platform, by X: source", with its
  copyright notice beneath it when it has one.
- A last line for this version: its copyright (the suite's, or the project's) and its licence.
