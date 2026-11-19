# Conway's Life (mscape)

The three Brookings Life models as mscape models (`ConwayLife.mscape.json`,
`ConwayLifeSmallWorld.mscape.json`, `SmallConwayLife.mscape.json`). The coded ports are in
`brookings-life-coded`. ConwayLifeSmallWorld leaves out the port's radius and random edge ratio, which
need a small-world network generator the metamodel lacks. `mscape.test.ts` compares each with its port.
