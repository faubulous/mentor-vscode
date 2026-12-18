# Index layouts of Mentor's store

Which rdf-stores index layout Mentor's store should use, now that the evaluator spike (`perf/results/evaluator-spike.md`) found that the graph-first indexes make every read over all graphs visit each of the 400+ graphs.
Measured on the local branch `perf/index-layouts` (based on `perf/evaluator-spike`, 946b2bc6), rdf-stores 2.8.0, mentor-rdf 2.9.0-iri-shapes.6, shacl-engine 1.1.6, @comunica/query-sparql 5.4.1, 2026-12-18. No product code was changed: the harness puts each layout into Mentor's `Store` before anything is loaded.

## Outcome

**Round 3 (section 8):**

- **G-inline is the only layout so far that indexes every pattern without a scan of a graph or of the store, at no extra memory.** It has G's orders, with the graph inlined as the last level of SPOG, POSG and OSPG. The store takes 208 MB (−6 % vs A, G +53 %), load 1.16×, workspace pass 3.11 s, target resolution 97 ms, SPARQL join with counts 2.0 ms (A 5.5 ms). Union reads take 2.2–6.6 µs, against 52–77 µs on A.
- **G-inline misses the reload ceiling:** 1.76× / 1.61× / 1.35× A for the 1k / 9k / 50k file (3.5 / 32 / 157 ms against 2.0 / 20 / 116 ms). It maintains four indexes: 1.1–1.3 µs per added quad against 0.44–0.67 µs. Six patterns are slower than A, by at most 0.3 ms (`(?,p,?,?)` count) and otherwise 0.5–1.8 µs.
- **H (A + SPOG) meets load and reload** (1.10×, 1.25–1.27×) **but not memory (+44 %)**, and keeps A's graph fan-out for `(?,p,o)`, `(?,p,?)` and `(?,?,o)`.
- **F remains the only layout within all three ceilings** (+4 %, 1.03×, 1.00–1.12×). It keeps the graph fan-out for `(?,p,o)` and `(?,rdf:type,C)` (55–56 µs, like A), and its `(?,?,o)` is 2× slower than A's.

**Rounds 1 and 2:**

- **Every layout with a graph-free subject index recovers the spike's gain inside the store, F included.** Workspace pass: A 15.4 s → 3.40–3.49 s (B–G), with the separate union index at 3.33 s. Target resolution: 3,346 ms → 91–94 ms, with the union index at 73 ms (run 1). The spike's reads are `(s,p,?)` and `(s,rdf:type,?)`, which every layout but A answers from SPOG.
- **Against the ceilings (+35 % store memory, +35 % load and reload), only F passes all three:** store +4 %, load 1.03×, reload 0.99–1.08×. C passes memory (+19 %) and load (1.08×) but reloads 1.34–1.57×. E sits at +36 % memory, 1.16× load, 1.44–1.63× reload. G is at +53 % memory, 1.26× load, 1.60–2.11× reload.
- **F does not fix the union reads without a subject:** `(?,p,o)`, `(?,p,?)` and `(?,rdf:type,C)` still fan out over the 412 graphs. `(?,p,o)` takes 56 µs and `(?,rdf:type,C)` 59 µs, like A's 77 and 60 µs, against 10–14 µs with POSG. `(?,?,o)` iterates graphs and predicates: 194 µs median, against 90 µs on A. G needs no scan of a graph or of the store for any pattern: at most it iterates predicates, or for `(s,?,?,g)` and `(s,p,?,g)` the subject's statements in all graphs (table 1). That comes at the cost above.
- **Compact structures for G:** sorted blocks (bundled `RdfStoreIndexSortedBlocks`) for SPOG, POSG and OSPG bring the store to 101 MB, −54 % vs A with four indexes. Inserting into them costs about 3× per quad, though: load 1.81×, reload 2.2–3.3×. Batching per graph does not help (section 7).
- **SPARQL:** the layout matters less than the source. Mentor's `asSource()` has no `countQuads`, so Comunica reads every pattern a second time to count it. With Mentor's source the join query takes 107–128 ms on the nested-Map layouts and 60 ms with sorted blocks. With `countQuads` it takes 2.0–2.5 ms, except A (5.4–5.6 ms) and F (14 ms), whose `(?,?,o)` fans out. The incoming-links query is about the same on every layout (median under 1.5 ms, p90 55–71 ms for IRIs with many links).

## Variants

Every variant has the term dictionary and data factory of `RdfStore.createDefault()`. Only the index orders differ, and for the compact G variants also the structure of some indexes. Index order matters because rdf-stores prefers the earlier index when two score the same.

| variant | indexes (in this order) | structure |
| --- | --- | --- |
| A (today) | GSPO, GPOS, GOSP | nested Maps (`createDefault`) |
| B | GSPO, SPOG, POSG, OSPG | nested Maps |
| C | GSPO, SPOG, POSG | nested Maps |
| D | SPOG, POSG, OSPG | nested Maps |
| E | GSPO, GPOS, SPOG, POSG | nested Maps |
| F | GSPO, GPOS, SPOG | nested Maps |
| G | SPOG, GPOS, POSG, OSPG | nested Maps |
| G-sorted | SPOG, GPOS, POSG, OSPG | SPOG, POSG, OSPG as `RdfStoreIndexSortedBlocks` (the structure of `createOrdered`), GPOS nested Maps |
| G-sorted-all | SPOG, GPOS, POSG, OSPG | all four as `RdfStoreIndexSortedBlocks` |
| G-record | SPOG, GPOS, POSG, OSPG | SPOG, POSG, OSPG as `RdfStoreIndexNestedRecordQuoted`; memory only |
| G-inline (run 3) | SPOG, GPOS, POSG, OSPG | SPOG, POSG, OSPG as the prototype `InlineLeafNestedMapIndex` (graph id inline, a Set from two graphs on), GPOS nested Maps |
| H (run 3) | GSPO, GPOS, GOSP, SPOG | nested Maps |

`indexConstructor` receives the store's options, not the component order. rdf-stores calls it once per index, in the order of `indexCombinations`, so the harness assigns structures with a counter and checks each index's class and order after construction (`IndexLayoutVariant._verifyStructures`). Nested records (plain objects) were measured for memory only: they hold more than nested Maps (table below).

## Method

- **Corpus:** the evaluator spike's corpus: 200 generated files (392,541 triples, the 50k vocabulary included) plus the 50k-triple mixed document (49,260) as an extra file. All 201 files go through Mentor's indexing pipeline (parse, load, OWL reasoner), with the framework vocabularies (no inference) and the presets 1.1.0 as shapes. Store: 582,173 quads (137,040 inferred) in 412 graphs: 201 file graphs, 201 inference graphs, framework and preset graphs. The workspace graph is the 209 asserted file and framework graphs (444,882 triples).
- **Runtime:** everything ran in VS Code's Electron (`ELECTRON_RUN_AS_NODE=1 /usr/share/code/code --expose-gc`: Electron 43.8.13, Node 24.22.3, V8 15.0.245.31-electron.0, pointer compression, heap limit 4,192 MB), from esbuild bundles. No vitest, no profiler.
- **Memory:** one process per variant and run, 3 runs each (identical to 0.1 MB). The figure is heap used plus `external` after forced GC. Sorted blocks keep their quads in Int32Array backing stores, which `heapUsed` leaves out; Electron reports them under `external` only (`arrayBuffers` stays 0). The store's share is the memory with the store loaded minus the memory after its rdf-stores store is swapped for an empty one with the same layout. Document contexts and corpus texts are held in both readings.
- **Timings:** 3 warm-up + 20 measured rounds. Variants are interleaved, with the order rotating per round. Median and p90 are nearest rank. Six processes ran one after another: plans + load, lookups + counts, restricted unions, SPARQL, targets + workspace pass, reload. Nothing else was measured at the same time. Load builds a new store per run. The other sections keep one loaded store per variant in the same process, with document contexts dropped after loading.
- **Lookups:** terms come from asserted statements drawn with a seeded generator, the same for every variant: 50 cases per pattern and round (2 for `(?,?,?,?)`). Each lookup is timed alone, and every result is read through `Store.matchQuads`. `countQuads` uses the same cases. The graph-only pattern draws file graphs uniformly. `rdf:type` draws a class uniformly from the distinct classes, so that `owl:Class` does not dominate. Before the tables are written, all variants are checked to return the same number of results per case.
- **Restricted unions:** the two loops Mentor runs today, over the workspace graph (209 graphs) and over every graph (412): one read with the graph unbound, filtered by a `Set` of graph URIs (the spike's `WorkspaceGraphView`), against one read per graph.
- **SPARQL:** Comunica as Mentor's query service calls it: `queryBindings(query, { sources: [{ type: 'rdfjs', value: store.asSource() }], unionDefaultGraph: true })`, reading every binding, 10 queries per row and round. Mentor's `asSource()` exposes only `match`, so Comunica estimates cardinalities by reading `match` once more. The second source adds `countQuads`.
- **Target resolution and workspace pass:** the spike's `TargetResolver` and its shacl-engine workspace pass (per (shape, focus node) pair, recording on, engine built per run). Both run through each variant's `WorkspaceGraphView` (one unbound read per pattern, filtered by graph), with the spike's separate graph-free `UnionGraphIndex` as the reference. The files' statements are read beforehand, outside the timed span.
- **Reload:** for the file closest to 1k asserted triples, the one closest to 10k, and the 50k document: `deleteGraphs([graph], true)`, then the asserted quads added again one by one with `store.add`, then `executeInference`. No parsing. Per-quad costs: remove = remove time / (asserted + inferred), add = add time / asserted.

### Machine

- CPU: 13th Gen Intel(R) Core(TM) i9-13900H (20 logical cores)
- Memory: 31 GB, OS: Linux 7.3.7-200.fc44.x86_64
- VS Code's Electron 43.8.13 (Node 24.22.3, V8 15.0.245.31-electron.0), flags `--expose-gc`

## Results

### 1. Which index answers each pattern

Read from each store's best-index table (rdf-stores' `getBestIndexLookupTable`, which `readQuads` and `countQuads` use). "Iterates X" means the lookup walks every key of X before it reaches the last bound component: over graphs (G), predicates (P) and so on. No entry means the bound components are a prefix of the index. Patterns are in SPOG order; `?` is unbound.

| pattern | A: GSPO, GPOS, GOSP | B: GSPO, SPOG, POSG, OSPG | C: GSPO, SPOG, POSG | D: SPOG, POSG, OSPG | E: GSPO, GPOS, SPOG, POSG | F: GSPO, GPOS, SPOG | G: SPOG, GPOS, POSG, OSPG |
| --- | --- | --- | --- | --- | --- | --- | --- |
| (?,?,?,?) | GSPO | GSPO | GSPO | SPOG | GSPO | GSPO | SPOG |
| (s,?,?,?) | GSPO, iterates G | SPOG | SPOG | SPOG | SPOG | SPOG | SPOG |
| (?,p,?,?) | GPOS, iterates G | POSG | POSG | POSG | POSG | GPOS, iterates G | POSG |
| (s,p,?,?) | GSPO, iterates G | SPOG | SPOG | SPOG | SPOG | SPOG | SPOG |
| (?,?,o,?) | GOSP, iterates G | OSPG | POSG, iterates P | OSPG | POSG, iterates P | GPOS, iterates GP | OSPG |
| (s,?,o,?) | GOSP, iterates G | OSPG | SPOG, iterates P | OSPG | SPOG, iterates P | SPOG, iterates P | OSPG |
| (?,p,o,?) | GPOS, iterates G | POSG | POSG | POSG | POSG | GPOS, iterates G | POSG |
| (s,p,o,?) | GSPO, iterates G | SPOG | SPOG | SPOG | SPOG | SPOG | SPOG |
| (?,?,?,g) | GSPO | GSPO | GSPO | SPOG, iterates SPO | GSPO | GSPO | GPOS |
| (s,?,?,g) | GSPO | GSPO | GSPO | SPOG, iterates PO | GSPO | GSPO | SPOG, iterates PO |
| (?,p,?,g) | GPOS | GSPO, iterates S | GSPO, iterates S | POSG, iterates OS | GPOS | GPOS | GPOS |
| (s,p,?,g) | GSPO | GSPO | GSPO | SPOG, iterates O | GSPO | GSPO | SPOG, iterates O |
| (?,?,o,g) | GOSP | GSPO, iterates SP | GSPO, iterates SP | OSPG, iterates SP | GPOS, iterates P | GPOS, iterates P | GPOS, iterates P |
| (s,?,o,g) | GOSP | GSPO, iterates P | GSPO, iterates P | OSPG, iterates P | GSPO, iterates P | GSPO, iterates P | OSPG, iterates P |
| (?,p,o,g) | GPOS | POSG, iterates S | POSG, iterates S | POSG, iterates S | GPOS | GPOS | GPOS |
| (s,p,o,g) | GSPO | GSPO | GSPO | SPOG | GSPO | GSPO | SPOG |

Compact G variants pick the same indexes as G.

- **Never more than a prefix lookup plus a filter at the leaf:** G and B. G is the only one with 4 indexes that does this for the graph-bound patterns too. `(s,?,?,g)` and `(s,p,?,g)` go to SPOG and filter the graph at the leaf, which walks every statement of the subject across graphs (a handful). `(?,?,o,g)` and `(s,?,o,g)` iterate the predicates.
- **Full scans:** D for `(?,?,?,g)`, which every reload, `deleteGraphs` and reasoner run issues. B and C iterate a whole graph for `(?,?,o,g)`. F iterates graphs and predicates for `(?,?,o,?)`.
- **A** fans out over all 412 graphs for every pattern with the graph unbound.

### 2. Memory (Electron, heap used + external after forced GC, median of 3 runs)

The store's share is the memory retained by the rdf-stores store (indexes and term dictionary). "Process" is everything after loading: store, document contexts, corpus texts, framework and presets. All variants hold the same 582,173 quads (137,040 inferred) in 412 graphs.

| variant | indexes | store MB | store vs. A | store MB per 1M quads | process MB | process vs. A |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| A | GSPO, GPOS, GOSP | 221.2 | 0 % | 380 | 411.8 | 0 % |
| B | GSPO, SPOG, POSG, OSPG | 379.1 | +71 % | 651 | 569.5 | +38 % |
| C | GSPO, SPOG, POSG | 262.8 | +19 % | 451 | 453.1 | +10 % |
| D | SPOG, POSG, OSPG | 300.8 | +36 % | 517 | 491.0 | +19 % |
| E | GSPO, GPOS, SPOG, POSG | 300.6 | +36 % | 516 | 491.1 | +19 % |
| F | GSPO, GPOS, SPOG | 230.9 | +4 % | 397 | 421.5 | +2 % |
| G | SPOG, GPOS, POSG, OSPG | 338.6 | +53 % | 582 | 529.0 | +28 % |
| G-sorted | G, SPOG/POSG/OSPG as sorted blocks | 101.0 | −54 % | 174 | 291.6 | −29 % |
| G-sorted-all | G, all four as sorted blocks | 78.8 | −64 % | 135 | 269.5 | −35 % |
| G-record | G, SPOG/POSG/OSPG as nested records | 430.2 | +94 % | 739 | 620.7 | +51 % |

The cost of each nested-Map index, from differences between variants (the dictionary is the same in all): OSPG 116 MB (B − C), GSPO 78 MB (OSPG − (D − C)), POSG 70 MB (E − F), GPOS 38 MB (POSG − (C − F)), SPOG = GOSP + 10 MB (F − A). Graph-last indexes cost more than the graph-first ones of the same order, because nearly every (s,p,o) path ends in its own Map with one graph in it. Sorted blocks hold a quad in four Int32 entries per index, in leaves of 512 quads.

### 3. Load and reload

The whole corpus into a new store per run: 201 files through the indexing pipeline (parse, load, infer). The parse share is the same in every variant. Run 1 had A–G; run 2 had A, E, G and the compact variants. The two runs agree on the ratios to within 0.02 for E and G.

| variant | run 1 median / p90 ms | vs. A | run 2 median / p90 ms | vs. A |
| --- | --- | ---: | --- | ---: |
| A | 1,415 / 1,561 | 1.00× | 1,559 / 1,624 | 1.00× |
| B | 1,822 / 2,073 | 1.29× | | |
| C | 1,532 / 1,771 | 1.08× | | |
| D | 5,442 / 6,001 | 3.85× | | |
| E | 1,643 / 1,865 | 1.16× | 1,831 / 2,006 | 1.17× |
| F | 1,455 / 1,662 | 1.03× | | |
| G | 1,782 / 2,057 | 1.26× | 1,993 / 2,101 | 1.28× |
| G-sorted | | | 2,829 / 2,947 | 1.81× |
| G-sorted-all | | | 3,020 / 3,165 | 1.94× |

#### Reload of one file

| file | variant | remove ms | add ms | infer ms | total ms (median / p90) | remove µs per quad | add µs per quad |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: |
| small ontology-144.ttl (1000 + 250 inferred) | A | 0.97 | 0.45 | 0.51 | 1.94 / 2.18 | 0.78 | 0.45 |
| small ontology-144.ttl (1000 + 250 inferred) | B | 2.16 | 1.33 | 0.72 | 4.30 / 4.70 | 1.73 | 1.33 |
| small ontology-144.ttl (1000 + 250 inferred) | C | 1.54 | 0.82 | 0.64 | 3.05 / 3.76 | 1.24 | 0.82 |
| small ontology-144.ttl (1000 + 250 inferred) | D | 90.7 | 1.50 | 79.9 | 172 / 190 | 72.6 | 1.50 |
| small ontology-144.ttl (1000 + 250 inferred) | E | 1.60 | 0.89 | 0.63 | 3.17 / 3.42 | 1.28 | 0.89 |
| small ontology-144.ttl (1000 + 250 inferred) | F | 1.04 | 0.51 | 0.52 | 2.10 / 2.67 | 0.83 | 0.51 |
| small ontology-144.ttl (1000 + 250 inferred) | G | 1.82 | 1.34 | 0.68 | 3.83 / 4.73 | 1.46 | 1.34 |
| medium mixed-159.ttl (8881 + 2857 inferred) | A | 8.61 | 3.78 | 4.31 | 16.9 / 24.7 | 0.73 | 0.43 |
| medium mixed-159.ttl (8881 + 2857 inferred) | B | 18.0 | 11.7 | 6.84 | 37.9 / 49.1 | 1.53 | 1.31 |
| medium mixed-159.ttl (8881 + 2857 inferred) | C | 12.8 | 6.67 | 5.65 | 25.6 / 35.2 | 1.09 | 0.75 |
| medium mixed-159.ttl (8881 + 2857 inferred) | D | 96.4 | 12.9 | 92.2 | 201 / 225 | 8.22 | 1.45 |
| medium mixed-159.ttl (8881 + 2857 inferred) | E | 12.4 | 7.42 | 5.67 | 26.5 / 33.0 | 1.06 | 0.84 |
| medium mixed-159.ttl (8881 + 2857 inferred) | F | 8.73 | 4.26 | 4.82 | 18.1 / 24.3 | 0.74 | 0.48 |
| medium mixed-159.ttl (8881 + 2857 inferred) | G | 17.2 | 11.8 | 6.63 | 35.6 / 44.2 | 1.47 | 1.33 |
| large document-50k.ttl (49260 + 12671 inferred) | A | 47.2 | 29.4 | 30.8 | 107 / 119 | 0.76 | 0.60 |
| large document-50k.ttl (49260 + 12671 inferred) | B | 75.2 | 72.5 | 41.4 | 189 / 220 | 1.21 | 1.47 |
| large document-50k.ttl (49260 + 12671 inferred) | C | 57.8 | 44.7 | 40.1 | 143 / 161 | 0.93 | 0.91 |
| large document-50k.ttl (49260 + 12671 inferred) | D | 144 | 56.0 | 131 | 334 / 370 | 2.32 | 1.14 |
| large document-50k.ttl (49260 + 12671 inferred) | E | 62.0 | 48.0 | 38.6 | 154 / 584 | 1.00 | 0.98 |
| large document-50k.ttl (49260 + 12671 inferred) | F | 42.9 | 29.9 | 32.7 | 106 / 115 | 0.69 | 0.61 |
| large document-50k.ttl (49260 + 12671 inferred) | G | 65.3 | 68.9 | 37.7 | 171 / 192 | 1.05 | 1.40 |

Total reload time relative to A, from this run (run 1). The compact variants are in section 7.

| variant | small (1k) | medium (9k) | large (50k) |
| --- | ---: | ---: | ---: |
| B | 2.22× | 2.24× | 1.77× |
| C | 1.57× | 1.51× | 1.34× |
| D | 89× | 11.9× | 3.12× |
| E | 1.63× | 1.57× | 1.44× |
| F | 1.08× | 1.07× | 0.99× |
| G | 1.97× | 2.11× | 1.60× |

The extra cost is index maintenance: G and B take 1.3–1.5 µs per added quad, against 0.43–0.60 µs on A. Removing costs 1.0–1.7 µs per quad against 0.73–0.78 µs. `(?,?,?,g)`, which `deleteGraphs` and the reasoner read, is as fast on G (GPOS) as on A (section 4). D has no graph-first index, so every removal and reasoner run scans the store.

### 4. Lookups

#### Reads of every pattern

| pattern | results (median) | A µs | B µs | C µs | D µs | E µs | F µs | G µs |
| --- | ---: | --- | --- | --- | --- | --- | --- | --- |
| (?,?,?,?) | 582,173 | 97,008 / 105,718 | 98,587 / 104,238 | 97,285 / 102,212 | 111,358 / 117,086 | 97,554 / 102,179 | 102,557 / 109,631 | 110,510 / 116,929 |
| (s,?,?,?) | 5 | 57.7 / 98.7 | 3.30 / 4.15 | 3.33 / 4.24 | 3.28 / 4.06 | 3.46 / 4.53 | 3.44 / 4.45 | 3.09 / 3.87 |
| (?,p,?,?) | 44,042 | 5,002 / 20,875 | 7,169 / 33,754 | 6,685 / 31,231 | 7,686 / 33,028 | 6,743 / 30,913 | 4,970 / 20,920 | 6,814 / 31,393 |
| (s,p,?,?) | 1 | 56.4 / 87.8 | 2.54 / 3.30 | 2.63 / 3.40 | 2.64 / 3.43 | 2.65 / 3.36 | 2.79 / 3.64 | 2.62 / 3.40 |
| (?,?,o,?) | 22 | 90.1 / 5,626 | 19.4 / 5,803 | 18.2 / 4,902 | 19.2 / 5,843 | 17.9 / 4,868 | 194 / 3,484 | 19.1 / 5,777 |
| (s,?,o,?) | 1 | 55.2 / 89.6 | 2.87 / 3.97 | 3.22 / 4.27 | 2.70 / 3.84 | 3.35 / 4.42 | 3.05 / 4.06 | 2.77 / 3.79 |
| (?,p,o,?) | 22 | 76.5 / 3,384 | 14.3 / 5,066 | 12.7 / 4,847 | 13.1 / 4,887 | 12.2 / 4,814 | 55.8 / 3,276 | 13.5 / 4,917 |
| (s,p,o,?) | 1 | 56.0 / 84.8 | 2.98 / 4.01 | 3.04 / 4.20 | 2.88 / 3.78 | 3.04 / 4.07 | 2.84 / 3.91 | 2.98 / 3.99 |
| (?,?,?,g) | 644 | 78.2 / 137 | 78.7 / 142 | 74.9 / 134 | 42,400 / 45,200 | 77.1 / 151 | 76.6 / 134 | 66.8 / 117 |
| (s,?,?,g) | 4 | 2.18 / 3.20 | 2.82 / 3.71 | 2.79 / 3.71 | 3.52 / 4.52 | 2.81 / 3.76 | 2.68 / 3.41 | 3.20 / 4.02 |
| (?,p,?,g) | 985 | 106 / 902 | 188 / 3,329 | 180 / 2,227 | 5,044 / 15,260 | 106 / 918 | 107 / 920 | 104 / 894 |
| (s,p,?,g) | 1 | 1.86 / 2.71 | 2.16 / 3.23 | 2.11 / 3.10 | 2.86 / 3.86 | 2.21 / 3.07 | 2.25 / 2.97 | 2.51 / 3.23 |
| (?,?,o,g) | 1 | 3.03 / 113 | 243 / 5,710 | 236 / 2,826 | 17.1 / 2,127 | 5.01 / 60.6 | 4.37 / 36.6 | 4.72 / 37.6 |
| (s,?,o,g) | 1 | 1.84 / 3.09 | 3.13 / 4.45 | 2.97 / 4.09 | 2.83 / 4.09 | 2.37 / 3.60 | 2.40 / 3.23 | 2.66 / 3.63 |
| (?,p,o,g) | 1 | 2.16 / 32.0 | 12.7 / 1,314 | 11.5 / 1,269 | 11.8 / 1,323 | 2.01 / 48.7 | 1.79 / 25.3 | 1.88 / 31.2 |
| (s,p,o,g) | 1 | 1.72 / 2.73 | 2.55 / 3.65 | 2.42 / 3.48 | 2.66 / 3.66 | 1.31 / 2.22 | 1.53 / 2.34 | 1.75 / 2.58 |
| (?,rdf:type,C,?) | 28 | 59.7 / 81.9 | 11.8 / 22.2 | 10.4 / 18.9 | 11.5 / 24.2 | 10.8 / 20.4 | 58.5 / 77.9 | 11.7 / 21.3 |
| (?,rdf:type,C,g) | 1 | 1.08 / 1.54 | 3.86 / 9.17 | 3.55 / 8.43 | 3.62 / 9.63 | 1.42 / 2.39 | 1.03 / 1.45 | 1.48 / 2.43 |

#### countQuads of every pattern

| pattern | results (median) | A µs | B µs | C µs | D µs | E µs | F µs | G µs |
| --- | ---: | --- | --- | --- | --- | --- | --- | --- |
| count (?,?,?,?) | 582,173 | 0.26 / 0.47 | 0.36 / 0.80 | 0.53 / 1.07 | 0.65 / 1.00 | 0.23 / 0.75 | 0.22 / 0.91 | 0.24 / 0.90 |
| count (s,?,?,?) | 5 | 51.8 / 78.1 | 1.99 / 2.57 | 2.05 / 2.69 | 1.95 / 2.46 | 2.04 / 2.79 | 1.99 / 2.61 | 1.98 / 2.51 |
| count (?,p,?,?) | 44,042 | 769 / 1,941 | 2,283 / 7,124 | 1,905 / 5,419 | 2,378 / 6,263 | 1,780 / 5,255 | 755 / 1,899 | 2,072 / 5,950 |
| count (s,p,?,?) | 1 | 49.0 / 72.7 | 2.01 / 2.63 | 1.94 / 2.57 | 2.04 / 2.68 | 2.00 / 2.58 | 2.06 / 2.69 | 2.21 / 2.80 |
| count (?,?,o,?) | 22 | 68.7 / 1,137 | 10.3 / 1,321 | 8.64 / 617 | 10.1 / 1,284 | 8.51 / 615 | 135 / 175 | 10.4 / 1,295 |
| count (s,?,o,?) | 1 | 42.9 / 66.6 | 2.11 / 3.13 | 1.63 / 2.45 | 1.87 / 2.88 | 1.64 / 3.03 | 1.54 / 2.88 | 2.08 / 3.08 |
| count (?,p,o,?) | 22 | 54.1 / 83.8 | 4.71 / 645 | 2.81 / 571 | 4.37 / 608 | 3.00 / 574 | 37.0 / 53.6 | 4.62 / 614 |
| count (s,p,o,?) | 1 | 48.9 / 72.1 | 2.06 / 2.90 | 1.15 / 1.83 | 2.07 / 2.76 | 1.03 / 2.56 | 1.06 / 1.92 | 2.25 / 3.02 |
| count (?,?,?,g) | 644 | 15.1 / 32.1 | 14.7 / 27.5 | 14.4 / 28.0 | 28,471 / 32,222 | 14.4 / 26.9 | 15.9 / 33.3 | 11.2 / 23.3 |
| count (s,?,?,g) | 4 | 1.10 / 1.66 | 1.68 / 2.45 | 1.47 / 2.23 | 2.22 / 3.12 | 1.53 / 2.32 | 1.61 / 2.30 | 1.81 / 2.63 |
| count (?,p,?,g) | 985 | 18.4 / 85.3 | 78.4 / 1,559 | 74.0 / 878 | 2,964 / 8,269 | 17.1 / 77.1 | 17.8 / 88.8 | 17.0 / 77.2 |
| count (s,p,?,g) | 1 | 1.03 / 1.68 | 1.62 / 2.51 | 1.24 / 2.10 | 2.25 / 3.47 | 1.20 / 2.02 | 1.38 / 2.09 | 1.38 / 2.17 |
| count (?,?,o,g) | 1 | 1.35 / 14.2 | 163 / 3,289 | 157 / 1,660 | 11.9 / 1,483 | 2.19 / 4.14 | 1.45 / 2.62 | 2.26 / 4.47 |
| count (s,?,o,g) | 1 | 0.74 / 1.40 | 2.46 / 3.55 | 2.03 / 3.04 | 2.18 / 3.47 | 0.72 / 1.00 | 0.72 / 0.94 | 1.47 / 1.99 |
| count (?,p,o,g) | 1 | 0.68 / 1.06 | 6.82 / 863 | 5.80 / 804 | 5.79 / 848 | 0.42 / 0.56 | 0.42 / 0.54 | 0.43 / 0.56 |
| count (s,p,o,g) | 1 | 0.62 / 1.02 | 1.82 / 2.64 | 1.60 / 2.28 | 2.11 / 3.00 | 0.34 / 0.43 | 0.33 / 0.42 | 0.47 / 0.76 |
| count (?,rdf:type,C,?) | 28 | 47.8 / 60.7 | 4.15 / 8.24 | 3.65 / 7.15 | 4.11 / 8.68 | 3.61 / 6.91 | 43.6 / 54.6 | 4.11 / 7.76 |
| count (?,rdf:type,C,g) | 1 | 0.61 / 0.98 | 1.93 / 3.77 | 1.72 / 3.47 | 1.87 / 4.09 | 0.85 / 1.72 | 0.58 / 0.89 | 0.82 / 1.78 |

#### Counting the store and the workspace graph

| count | value | A µs | B µs | C µs | D µs | E µs | F µs | G µs |
| --- | ---: | --- | --- | --- | --- | --- | --- | --- |
| store.size | 582,173 | 1.47 / 1.88 | 1.68 / 2.67 | 1.75 / 3.05 | 1.67 / 2.55 | 2.27 / 3.26 | 1.96 / 2.65 | 1.76 / 2.75 |
| countQuads(?,?,?,?) | 582,173 | 0.46 / 1.14 | 0.55 / 0.96 | 0.60 / 1.56 | 0.59 / 1.68 | 1.53 / 1.73 | 0.64 / 1.62 | 0.74 / 1.23 |
| countQuads(?,rdf:type,?,?) | 243,425 | 957 / 1,026 | 6,472 / 7,776 | 5,913 / 6,818 | 6,322 / 8,140 | 5,331 / 5,922 | 964 / 1,114 | 5,915 / 6,853 |
| sum of countQuads(?,?,?,g) over the workspace graph (209 graphs, the view's size) | 444,882 | 10,925 / 12,071 | 13,405 / 15,718 | 10,240 / 12,899 | 5,962,105 / 6,375,524 | 10,476 / 11,004 | 11,769 / 13,449 | 7,690 / 8,637 |

#### Unions restricted to a set of graphs (Mentor's two hot loops)

| pattern | results (median) | A µs | B µs | C µs | D µs | E µs | F µs | G µs |
| --- | ---: | --- | --- | --- | --- | --- | --- | --- |
| (s,?,?,?) over the workspace graph (209 graphs), filtered | 4 | 49.3 / 68.9 | 3.29 / 4.02 | 3.31 / 3.98 | 3.51 / 4.24 | 3.29 / 4.00 | 3.34 / 4.00 | 3.25 / 3.99 |
| (s,?,?,?) over the workspace graph (209 graphs), per-graph | 4 | 68.4 / 74.3 | 72.9 / 86.6 | 72.5 / 84.0 | 115 / 123 | 72.3 / 85.2 | 74.4 / 87.7 | 115 / 125 |
| (s,p,?,?) over the workspace graph (209 graphs), filtered | 1 | 34.4 / 39.1 | 1.74 / 2.31 | 1.63 / 2.19 | 1.25 / 1.99 | 1.61 / 2.19 | 1.82 / 2.45 | 1.30 / 2.07 |
| (s,p,?,?) over the workspace graph (209 graphs), per-graph | 1 | 67.5 / 73.0 | 70.5 / 77.0 | 69.6 / 75.1 | 73.2 / 80.8 | 70.2 / 76.0 | 70.8 / 76.3 | 73.7 / 81.2 |
| (?,p,o,?) over the workspace graph (209 graphs), filtered | 22 | 66.9 / 3,354 | 12.9 / 5,045 | 12.2 / 5,247 | 13.3 / 4,999 | 12.6 / 5,047 | 68.6 / 3,348 | 13.6 / 5,095 |
| (?,p,o,?) over the workspace graph (209 graphs), per-graph | 22 | 110 / 1,884 | 276 / 261,673 | 278 / 270,295 | 277 / 260,429 | 123 / 1,933 | 110 / 1,886 | 123 / 1,934 |
| (?,rdf:type,C,?) over the workspace graph (209 graphs), filtered | 26 | 54.3 / 68.2 | 10.8 / 21.9 | 10.0 / 20.9 | 11.0 / 25.9 | 9.78 / 19.0 | 54.6 / 68.2 | 10.6 / 20.1 |
| (?,rdf:type,C,?) over the workspace graph (209 graphs), per-graph | 26 | 86.9 / 98.7 | 279 / 579 | 276 / 572 | 279 / 583 | 90.4 / 108 | 87.2 / 97.8 | 91.7 / 109 |
| (s,?,?,?) over every graph (412 graphs), filtered | 5 | 46.2 / 60.1 | 3.23 / 4.07 | 3.11 / 3.94 | 3.35 / 4.11 | 3.01 / 3.73 | 3.02 / 3.69 | 3.02 / 3.77 |
| (s,?,?,?) over every graph (412 graphs), per-graph | 5 | 144 / 159 | 155 / 180 | 154 / 179 | 224 / 241 | 155 / 185 | 152 / 183 | 226 / 245 |
| (s,p,?,?) over every graph (412 graphs), filtered | 1 | 34.1 / 39.0 | 1.82 / 2.41 | 1.75 / 2.40 | 1.44 / 2.12 | 1.87 / 2.41 | 1.77 / 2.31 | 1.44 / 2.09 |
| (s,p,?,?) over every graph (412 graphs), per-graph | 1 | 146 / 159 | 150 / 164 | 152 / 167 | 145 / 162 | 151 / 168 | 151 / 166 | 145 / 161 |
| (?,p,o,?) over every graph (412 graphs), filtered | 17 | 58.0 / 3,352 | 9.72 / 5,290 | 9.37 / 5,511 | 9.99 / 5,313 | 9.32 / 5,305 | 57.8 / 3,324 | 10.2 / 5,305 |
| (?,p,o,?) over every graph (412 graphs), per-graph | 17 | 188 / 3,304 | 437 / 906,299 | 445 / 915,761 | 440 / 902,566 | 196 / 3,323 | 187 / 3,290 | 198 / 3,353 |
| (?,rdf:type,C,?) over every graph (412 graphs), filtered | 28 | 53.5 / 68.3 | 10.6 / 23.2 | 10.0 / 21.4 | 10.5 / 26.8 | 9.73 / 20.1 | 53.6 / 69.4 | 10.5 / 20.5 |
| (?,rdf:type,C,?) over every graph (412 graphs), per-graph | 28 | 165 / 187 | 548 / 1,336 | 544 / 1,334 | 547 / 1,357 | 171 / 193 | 164 / 184 | 172 / 196 |

### 5. SPARQL through Comunica (union, graph unbound)

| query | source | results (median) | A ms | B ms | C ms | D ms | E ms | F ms | G ms |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- | --- |
| incoming links: SELECT ?s ?p WHERE { ?s ?p <iri> } | asSource() (match only, as Mentor) | 2 | 0.98 / 70.4 | 0.79 / 71.0 | 0.79 / 69.2 | 0.78 / 71.1 | 0.78 / 67.5 | 1.48 / 66.8 | 0.78 / 70.9 |
| incoming links: SELECT ?s ?p WHERE { ?s ?p <iri> } | asSource() + countQuads | 2 | 0.84 / 64.3 | 0.75 / 65.9 | 0.75 / 65.6 | 0.78 / 66.2 | 0.76 / 62.6 | 1.27 / 60.3 | 0.76 / 64.7 |
| instances and their incoming links: SELECT * WHERE { ?x a <C> . ?s ?p ?x } LIMIT 1000 | asSource() (match only, as Mentor) | 41 | 117 / 122 | 112 / 116 | 115 / 120 | 122 / 128 | 112 / 117 | 128 / 138 | 122 / 128 |
| instances and their incoming links: SELECT * WHERE { ?x a <C> . ?s ?p ?x } LIMIT 1000 | asSource() + countQuads | 41 | 5.40 / 8.96 | 2.02 / 2.95 | 2.34 / 3.74 | 2.03 / 2.81 | 2.34 / 3.78 | 14.1 / 22.4 | 2.02 / 2.84 |

### 6. The spike's target resolution and workspace pass through the store

The spike measured on system Node: target resolution 4,162 ms (store view), 219 ms (union index); workspace pass 18.0 s (store view), 3.76 s (union index).

#### Target resolution, per file, 200 files

| data | pairs | median ms | p90 ms | vs. A (median) |
| --- | ---: | ---: | ---: | --- |
| A | 246,817 | 3,346 | 3,405 | 1.00× |
| B | 246,817 | 91.0 | 93.3 | 0.03× |
| C | 246,817 | 94.3 | 97.1 | 0.03× |
| D | 246,817 | 91.2 | 99.9 | 0.03× |
| E | 246,817 | 90.9 | 99.6 | 0.03× |
| F | 246,817 | 92.9 | 99.0 | 0.03× |
| G | 246,817 | 90.6 | 93.9 | 0.03× |
| union index (spike reference) | 246,817 | 72.6 | 77.8 | 0.02× |

#### Workspace pass, 200 files

| data | results | median ms | p90 ms | vs. A (median) |
| --- | ---: | ---: | ---: | --- |
| A | 41,879 | 15,386 | 16,837 | 1.00× |
| B | 41,879 | 3,465 | 3,879 | 0.23× |
| C | 41,879 | 3,451 | 4,140 | 0.22× |
| D | 41,879 | 3,401 | 4,089 | 0.22× |
| E | 41,879 | 3,421 | 4,095 | 0.22× |
| F | 41,879 | 3,488 | 3,869 | 0.23× |
| G | 41,879 | 3,462 | 4,104 | 0.23× |
| union index (spike reference) | 41,879 | 3,334 | 3,824 | 0.22× |

### 7. Compact structures for G's graph-last indexes

G exceeds the memory ceiling (+53 % for the store), so its three graph-last indexes were tried in the bundled structures. GPOS stays a nested Map, and the order is the same as G's. Run 2 (A, E, G, G-sorted, G-sorted-all) repeats every section, interleaved like run 1. Memory is in section 2. A custom leaf that keeps a single graph id inline was not built: sorted blocks already show that the memory can go, and the cost then moves to insertion (below).

- **Memory:** G-sorted 101 MB, G-sorted-all 79 MB, against 221 MB for A and 339 MB for G. Nested records (G-record) hold 430 MB.
- **Load:** G-sorted 1.81×, G-sorted-all 1.94× A (G 1.28×).
- **Reload:** G-sorted 2.2–3.3×, G-sorted-all 2.4–3.8× A (G 1.8–2.2× in this run).
- **Reads and counts:** point lookups cost up to about 1 µs more than G (binary search). Scans and counts are faster: `countQuads` is logarithmic, for example `(?,rdf:type,?,?)` takes 15 µs against 925 µs (A) and 6.7 ms (G). Per-graph loops over 412 graphs take about twice as long (317–431 µs).
- **Validation:** target resolution 122 ms (G 103 ms), workspace pass 3.68 s (G 3.52 s).

#### Insert of every quad into an empty store

This isolates index maintenance (and the dictionary) from parsing and reasoning. The quads are added one by one with `addQuad`, as Mentor adds them, or as one `addQuads` batch per graph. Only an all-sorted store can merge a batch (`setAll`). Even then, a batch smaller than 1/32 of the index is inserted quad by quad, so batching per file barely helps.

| variant | one by one, median / p90 ms | µs per quad | vs. A | addQuads per graph, median / p90 ms | µs per quad | vs. A |
| --- | --- | ---: | --- | --- | ---: | --- |
| A | 544 / 564 | 0.93 | 1.00× | 530 / 567 | 0.91 | 1.00× |
| C | 662 / 678 | 1.14 | 1.22× | 678 / 688 | 1.16 | 1.28× |
| E | 753 / 768 | 1.29 | 1.38× | 772 / 797 | 1.33 | 1.46× |
| F | 543 / 553 | 0.93 | 1.00× | 546 / 566 | 0.94 | 1.03× |
| G | 914 / 923 | 1.57 | 1.68× | 942 / 959 | 1.62 | 1.78× |
| G-sorted | 1,766 / 1,814 | 3.03 | 3.25× | 1,759 / 1,786 | 3.02 | 3.32× |
| G-sorted-all | 2,021 / 2,041 | 3.47 | 3.71× | 1,634 / 1,668 | 2.81 | 3.08× |

#### Reload of one file

| file | variant | remove ms | add ms | infer ms | total ms (median / p90) | remove µs per quad | add µs per quad |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: |
| small ontology-144.ttl (1000 + 250 inferred) | A | 1.16 | 0.52 | 0.53 | 2.22 / 3.33 | 0.92 | 0.52 |
| small ontology-144.ttl (1000 + 250 inferred) | E | 1.73 | 1.09 | 0.70 | 3.60 / 4.33 | 1.38 | 1.09 |
| small ontology-144.ttl (1000 + 250 inferred) | G | 2.01 | 1.49 | 0.74 | 4.31 / 4.83 | 1.61 | 1.49 |
| small ontology-144.ttl (1000 + 250 inferred) | G-sorted | 3.67 | 2.52 | 1.09 | 7.31 / 8.07 | 2.94 | 2.52 |
| small ontology-144.ttl (1000 + 250 inferred) | G-sorted-all | 4.01 | 2.96 | 1.33 | 8.41 / 9.38 | 3.21 | 2.96 |
| medium mixed-159.ttl (8881 + 2857 inferred) | A | 9.76 | 4.80 | 4.91 | 20.5 / 25.2 | 0.83 | 0.54 |
| medium mixed-159.ttl (8881 + 2857 inferred) | E | 15.3 | 10.6 | 7.88 | 34.3 / 40.4 | 1.31 | 1.19 |
| medium mixed-159.ttl (8881 + 2857 inferred) | G | 20.0 | 15.9 | 8.03 | 44.7 / 48.5 | 1.70 | 1.79 |
| medium mixed-159.ttl (8881 + 2857 inferred) | G-sorted | 28.3 | 20.8 | 10.7 | 62.8 / 65.5 | 2.41 | 2.35 |
| medium mixed-159.ttl (8881 + 2857 inferred) | G-sorted-all | 31.1 | 24.5 | 12.6 | 71.7 / 75.1 | 2.65 | 2.76 |
| large document-50k.ttl (49260 + 12671 inferred) | A | 55.9 | 33.3 | 37.3 | 127 / 136 | 0.90 | 0.68 |
| large document-50k.ttl (49260 + 12671 inferred) | E | 77.6 | 67.2 | 40.7 | 188 / 199 | 1.25 | 1.36 |
| large document-50k.ttl (49260 + 12671 inferred) | G | 94.1 | 88.3 | 43.0 | 223 / 250 | 1.52 | 1.79 |
| large document-50k.ttl (49260 + 12671 inferred) | G-sorted | 127 | 101 | 54.1 | 282 / 294 | 2.04 | 2.04 |
| large document-50k.ttl (49260 + 12671 inferred) | G-sorted-all | 127 | 114 | 59.6 | 305 / 313 | 2.05 | 2.32 |

#### Reads of every pattern

| pattern | results (median) | A µs | E µs | G µs | G-sorted µs | G-sorted-all µs |
| --- | ---: | --- | --- | --- | --- | --- |
| (?,?,?,?) | 582,173 | 95,632 / 106,600 | 95,675 / 108,009 | 114,109 / 130,460 | 49,107 / 54,640 | 49,073 / 53,924 |
| (s,?,?,?) | 5 | 52.3 / 94.9 | 3.21 / 3.98 | 3.03 / 4.07 | 3.75 / 5.95 | 3.66 / 5.62 |
| (?,p,?,?) | 44,042 | 4,965 / 20,263 | 6,422 / 30,882 | 7,696 / 34,912 | 3,149 / 18,223 | 3,117 / 18,437 |
| (s,p,?,?) | 1 | 56.1 / 89.9 | 2.59 / 3.54 | 2.50 / 3.43 | 3.42 / 5.52 | 3.57 / 6.43 |
| (?,?,o,?) | 22 | 88.8 / 5,764 | 17.4 / 4,887 | 18.9 / 6,477 | 7.04 / 3,193 | 7.17 / 3,176 |
| (s,?,o,?) | 1 | 54.2 / 88.1 | 3.12 / 4.64 | 2.86 / 4.47 | 3.35 / 5.10 | 3.36 / 5.19 |
| (?,p,o,?) | 22 | 76.1 / 3,375 | 12.0 / 5,024 | 13.6 / 5,459 | 8.35 / 3,093 | 8.34 / 3,126 |
| (s,p,o,?) | 1 | 56.9 / 87.7 | 2.80 / 3.86 | 2.86 / 3.83 | 3.57 / 5.44 | 3.62 / 5.39 |
| (?,?,?,g) | 644 | 82.5 / 163 | 77.5 / 156 | 68.0 / 132 | 66.0 / 119 | 46.5 / 84.7 |
| (s,?,?,g) | 4 | 2.23 / 3.78 | 2.68 / 3.95 | 3.18 / 4.18 | 3.20 / 5.13 | 3.26 / 4.87 |
| (?,p,?,g) | 985 | 109 / 916 | 106 / 911 | 109 / 966 | 104 / 887 | 69.2 / 817 |
| (s,p,?,g) | 1 | 2.08 / 3.13 | 2.19 / 3.59 | 2.45 / 3.31 | 2.89 / 4.97 | 2.83 / 4.45 |
| (?,?,o,g) | 1 | 3.11 / 57.9 | 4.91 / 42.9 | 4.97 / 35.7 | 4.63 / 41.4 | 10.1 / 53.9 |
| (s,?,o,g) | 1 | 2.06 / 3.28 | 2.42 / 3.91 | 2.62 / 3.91 | 3.48 / 6.58 | 3.35 / 5.25 |
| (?,p,o,g) | 1 | 2.34 / 53.9 | 2.01 / 45.7 | 1.97 / 44.1 | 1.93 / 62.8 | 3.81 / 34.2 |
| (s,p,o,g) | 1 | 1.93 / 3.10 | 1.45 / 2.43 | 1.70 / 2.93 | 2.72 / 4.81 | 2.50 / 4.33 |
| (?,rdf:type,C,?) | 28 | 59.4 / 96.0 | 10.1 / 20.0 | 11.5 / 21.3 | 5.18 / 9.72 | 4.98 / 8.40 |
| (?,rdf:type,C,g) | 1 | 1.05 / 1.71 | 1.44 / 2.40 | 1.48 / 2.45 | 1.36 / 2.33 | 2.28 / 4.14 |

#### countQuads of every pattern

| pattern | results (median) | A µs | E µs | G µs | G-sorted µs | G-sorted-all µs |
| --- | ---: | --- | --- | --- | --- | --- |
| count (?,?,?,?) | 582,173 | 0.23 / 0.32 | 0.19 / 0.80 | 0.28 / 0.81 | 0.37 / 0.96 | 0.20 / 0.79 |
| count (s,?,?,?) | 5 | 53.3 / 78.2 | 1.88 / 2.37 | 1.86 / 2.35 | 2.58 / 4.10 | 2.33 / 3.69 |
| count (?,p,?,?) | 44,042 | 746 / 1,869 | 1,705 / 5,129 | 2,373 / 6,855 | 1.38 / 4.32 | 1.29 / 4.18 |
| count (s,p,?,?) | 1 | 46.3 / 66.5 | 1.89 / 2.42 | 2.07 / 2.58 | 1.18 / 1.73 | 1.07 / 1.39 |
| count (?,?,o,?) | 22 | 66.5 / 1,101 | 8.55 / 603 | 9.99 / 1,614 | 2.72 / 4.19 | 2.67 / 4.17 |
| count (s,?,o,?) | 1 | 40.2 / 60.4 | 1.63 / 2.26 | 1.94 / 2.79 | 1.49 / 2.64 | 1.44 / 2.23 |
| count (?,p,o,?) | 22 | 52.5 / 78.2 | 2.76 / 572 | 4.72 / 663 | 2.60 / 4.50 | 2.57 / 4.26 |
| count (s,p,o,?) | 1 | 48.9 / 68.3 | 1.11 / 1.91 | 2.05 / 2.63 | 1.55 / 2.10 | 1.35 / 1.91 |
| count (?,?,?,g) | 644 | 15.0 / 30.0 | 14.1 / 26.8 | 11.7 / 27.7 | 11.2 / 23.3 | 2.49 / 3.73 |
| count (s,?,?,g) | 4 | 1.07 / 1.60 | 1.45 / 2.04 | 1.71 / 2.32 | 2.12 / 3.15 | 1.09 / 1.51 |
| count (?,p,?,g) | 985 | 18.4 / 84.5 | 16.8 / 76.5 | 17.7 / 150 | 17.2 / 79.2 | 2.72 / 4.04 |
| count (s,p,?,g) | 1 | 1.01 / 1.86 | 1.17 / 1.68 | 1.44 / 2.08 | 2.06 / 3.08 | 1.07 / 1.34 |
| count (?,?,o,g) | 1 | 1.29 / 11.1 | 2.07 / 3.90 | 2.30 / 4.47 | 2.22 / 4.24 | 5.51 / 10.8 |
| count (s,?,o,g) | 1 | 0.78 / 1.36 | 0.71 / 0.94 | 1.41 / 1.84 | 2.23 / 3.27 | 1.87 / 2.61 |
| count (?,p,o,g) | 1 | 0.67 / 0.99 | 0.43 / 0.54 | 0.44 / 0.56 | 0.48 / 0.65 | 1.84 / 2.47 |
| count (s,p,o,g) | 1 | 0.64 / 1.11 | 0.33 / 0.43 | 0.45 / 0.69 | 1.25 / 1.72 | 1.33 / 1.73 |
| count (?,rdf:type,C,?) | 28 | 46.5 / 56.6 | 3.29 / 6.45 | 4.16 / 7.82 | 2.27 / 3.06 | 2.04 / 2.61 |
| count (?,rdf:type,C,g) | 1 | 0.57 / 0.86 | 0.78 / 1.58 | 0.83 / 1.67 | 0.77 / 1.58 | 1.63 / 3.03 |

#### Counting

| count | value | A µs | E µs | G µs | G-sorted µs | G-sorted-all µs |
| --- | ---: | --- | --- | --- | --- | --- |
| store.size | 582,173 | 0.79 / 1.19 | 1.31 / 1.67 | 1.46 / 1.80 | 1.35 / 1.69 | 1.21 / 1.47 |
| countQuads(?,?,?,?) | 582,173 | 0.19 / 0.38 | 0.33 / 0.57 | 0.43 / 0.66 | 0.41 / 0.47 | 0.41 / 0.52 |
| countQuads(?,rdf:type,?,?) | 243,425 | 925 / 951 | 5,156 / 5,792 | 6,722 / 7,193 | 14.7 / 17.0 | 11.8 / 14.1 |
| sum of countQuads(?,?,?,g) over the workspace graph (209 graphs, the view's size) | 444,882 | 11,150 / 11,727 | 9,739 / 10,520 | 9,294 / 10,259 | 7,108 / 7,986 | 384 / 404 |

#### Unions restricted to a set of graphs

| pattern | results (median) | A µs | E µs | G µs | G-sorted µs | G-sorted-all µs |
| --- | ---: | --- | --- | --- | --- | --- |
| (s,?,?,?) over the workspace graph (209 graphs), filtered | 4 | 50.2 / 74.8 | 3.37 / 4.25 | 3.40 / 4.27 | 3.56 / 5.40 | 3.52 / 5.05 |
| (s,?,?,?) over the workspace graph (209 graphs), per-graph | 4 | 63.3 / 69.6 | 72.0 / 86.3 | 116 / 126 | 196 / 227 | 197 / 224 |
| (s,p,?,?) over the workspace graph (209 graphs), filtered | 1 | 36.1 / 42.9 | 1.87 / 2.65 | 1.56 / 2.42 | 1.90 / 2.69 | 1.91 / 2.74 |
| (s,p,?,?) over the workspace graph (209 graphs), per-graph | 1 | 63.6 / 69.6 | 66.7 / 73.5 | 69.5 / 77.2 | 155 / 167 | 155 / 167 |
| (?,p,o,?) over the workspace graph (209 graphs), filtered | 22 | 71.2 / 3,383 | 12.6 / 5,154 | 13.8 / 5,506 | 8.98 / 3,344 | 8.77 / 3,062 |
| (?,p,o,?) over the workspace graph (209 graphs), per-graph | 22 | 110 / 1,895 | 120 / 1,953 | 122 / 1,952 | 121 / 1,940 | 268 / 1,964 |
| (?,rdf:type,C,?) over the workspace graph (209 graphs), filtered | 26 | 54.9 / 69.3 | 9.69 / 19.9 | 10.8 / 21.6 | 5.04 / 8.54 | 4.99 / 9.22 |
| (?,rdf:type,C,?) over the workspace graph (209 graphs), per-graph | 26 | 82.0 / 93.7 | 86.5 / 105 | 87.8 / 108 | 86.1 / 103 | 200 / 217 |
| (s,?,?,?) over every graph (412 graphs), filtered | 5 | 51.1 / 70.1 | 3.19 / 4.04 | 3.17 / 4.07 | 3.27 / 4.59 | 3.17 / 4.53 |
| (s,?,?,?) over every graph (412 graphs), per-graph | 5 | 137 / 152 | 148 / 180 | 226 / 249 | 431 / 480 | 430 / 475 |
| (s,p,?,?) over every graph (412 graphs), filtered | 1 | 35.2 / 40.9 | 1.92 / 2.51 | 1.54 / 2.42 | 2.05 / 2.83 | 2.01 / 2.79 |
| (s,p,?,?) over every graph (412 graphs), per-graph | 1 | 137 / 150 | 140 / 155 | 138 / 157 | 317 / 338 | 317 / 338 |
| (?,p,o,?) over every graph (412 graphs), filtered | 17 | 63.0 / 3,358 | 9.55 / 5,400 | 10.3 / 5,722 | 7.73 / 3,036 | 7.68 / 3,013 |
| (?,p,o,?) over every graph (412 graphs), per-graph | 17 | 184 / 3,283 | 191 / 3,325 | 192 / 3,343 | 188 / 3,325 | 508 / 3,455 |
| (?,rdf:type,C,?) over every graph (412 graphs), filtered | 28 | 56.2 / 72.1 | 9.28 / 20.2 | 10.7 / 21.0 | 5.02 / 9.38 | 4.95 / 9.25 |
| (?,rdf:type,C,?) over every graph (412 graphs), per-graph | 28 | 156 / 175 | 159 / 181 | 160 / 186 | 160 / 183 | 372 / 408 |

#### SPARQL

| query | source | results (median) | A ms | E ms | G ms | G-sorted ms | G-sorted-all ms |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| incoming links: SELECT ?s ?p WHERE { ?s ?p <iri> } | asSource() (match only, as Mentor) | 2 | 0.95 / 63.6 | 0.76 / 66.2 | 0.76 / 69.3 | 0.68 / 59.8 | 0.78 / 58.4 |
| incoming links: SELECT ?s ?p WHERE { ?s ?p <iri> } | asSource() + countQuads | 2 | 0.85 / 59.9 | 0.76 / 62.8 | 0.76 / 62.5 | 0.72 / 55.5 | 0.77 / 54.4 |
| instances and their incoming links: SELECT * WHERE { ?x a <C> . ?s ?p ?x } LIMIT 1000 | asSource() (match only, as Mentor) | 41 | 111 / 115 | 107 / 110 | 120 / 125 | 60.3 / 64.7 | 59.9 / 64.3 |
| instances and their incoming links: SELECT * WHERE { ?x a <C> . ?s ?p ?x } LIMIT 1000 | asSource() + countQuads | 41 | 5.61 / 9.06 | 2.47 / 4.05 | 2.12 / 2.76 | 2.18 / 3.17 | 2.21 / 3.18 |

#### Target resolution and workspace pass

| data | pairs | median ms | p90 ms | vs. A (median) |
| --- | ---: | ---: | ---: | --- |
| A | 246,817 | 3,457 | 3,548 | 1.00× |
| E | 246,817 | 101 | 107 | 0.03× |
| G | 246,817 | 103 | 110 | 0.03× |
| G-sorted | 246,817 | 122 | 128 | 0.04× |
| G-sorted-all | 246,817 | 121 | 133 | 0.04× |
| union index (spike reference) | 246,817 | 82.9 | 85.8 | 0.02× |

| data | results | median ms | p90 ms | vs. A (median) |
| --- | ---: | ---: | ---: | --- |
| A | 41,879 | 16,449 | 16,850 | 1.00× |
| E | 41,879 | 3,680 | 3,980 | 0.22× |
| G | 41,879 | 3,517 | 3,627 | 0.21× |
| G-sorted | 41,879 | 3,683 | 4,157 | 0.22× |
| G-sorted-all | 41,879 | 3,607 | 4,097 | 0.22× |
| union index (spike reference) | 41,879 | 3,462 | 3,632 | 0.21× |

### 8. Round 3: inline graph leaf (G-inline) and H

Two more layouts, each against A, F and G in a run of its own (run 3; memory again 3 runs per variant, identical to 0.1 MB):

- **G-inline:** G's orders, with GPOS as rdf-stores' nested Maps. SPOG, POSG and OSPG are a prototype index (`perf/inline-leaf-nested-map-index.ts`, `InlineLeafNestedMapIndex`): nested Maps whose third level maps a term directly to the single graph id, become a Set when a second graph is added, and turn back into a number when one graph is left.
- **H:** GSPO, GPOS, GOSP, SPOG: today's three indexes plus SPOG, all bundled nested Maps.

#### Correctness of the prototype

`perf/index-layouts-verification.ts` compared G-inline (and H, G, F) with A:

- **Round trips:** 10 add/remove steps on small stores: a statement added twice, the same statement in a second graph, removing from one graph and from both, re-adding, removing an absent statement. After each step, every result and count of all 16 patterns equals A's. The leaf is a number for one graph, a Set for two, a number again after one removal, and the path is gone after the last.
- **Corpus:** 582,173 quads equal to A's. 6,001 pattern cases equal in reads and `countQuads`: 18 patterns with hits, 13 with terms mixed from two statements, which mostly miss. The corpus has 26,332 statements in two or more graphs, which became Set leaves in each of SPOG, POSG and OSPG.
- **Term enumeration:** `findTerms` and `countTerms` (which Mentor's paths do not call) were compared with rdf-stores' own nested-Map index on 50,000 quads: 690 cases equal.

#### Memory (Electron, heap used + external after forced GC, median of 3 runs)

| variant | indexes | store MB | store vs. A | store MB per 1M quads | process MB | process vs. A |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| A | GSPO, GPOS, GOSP | 221.3 | 0 % | 380 | 411.8 | 0 % |
| F | GSPO, GPOS, SPOG | 230.9 | +4 % | 397 | 421.5 | +2 % |
| G | SPOG, GPOS, POSG, OSPG | 338.6 | +53 % | 582 | 528.9 | +28 % |
| G-inline | SPOG (inline leaf), GPOS, POSG (inline leaf), OSPG (inline leaf) | 208.1 | −6 % | 357 | 398.5 | −3 % |
| H | GSPO, GPOS, GOSP, SPOG | 319.6 | +44 % | 549 | 510.1 | +24 % |

Inlining the graph saves 130 MB against G: four indexes in less memory than today's three.

#### Load, insert and reload

| variant | indexes | median ms | p90 ms | vs. A (median) |
| --- | --- | ---: | ---: | --- |
| A | GSPO, GPOS, GOSP | 1,434 | 1,517 | 1.00× |
| F | GSPO, GPOS, SPOG | 1,476 | 1,509 | 1.03× |
| G | SPOG, GPOS, POSG, OSPG | 1,806 | 1,887 | 1.26× |
| G-inline | SPOG (inline leaf), GPOS, POSG (inline leaf), OSPG (inline leaf) | 1,670 | 1,767 | 1.16× |
| H | GSPO, GPOS, GOSP, SPOG | 1,574 | 1,632 | 1.10× |

| variant | one by one, median / p90 ms | µs per quad | vs. A | addQuads per graph, median / p90 ms | µs per quad | vs. A |
| --- | --- | ---: | --- | --- | ---: | --- |
| A | 411 / 457 | 0.71 | 1.00× | 413 / 458 | 0.71 | 1.00× |
| F | 434 / 466 | 0.74 | 1.06× | 430 / 477 | 0.74 | 1.04× |
| G | 732 / 804 | 1.26 | 1.78× | 711 / 855 | 1.22 | 1.72× |
| G-inline | 584 / 680 | 1.00 | 1.42× | 577 / 762 | 0.99 | 1.40× |
| H | 544 / 617 | 0.93 | 1.32× | 551 / 622 | 0.95 | 1.33× |

| file | variant | remove ms | add ms | infer ms | total ms (median / p90) | remove µs per quad | add µs per quad |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: |
| small ontology-144.ttl (1000 + 250 inferred) | A | 1.03 | 0.45 | 0.49 | 1.97 / 2.57 | 0.83 | 0.45 |
| small ontology-144.ttl (1000 + 250 inferred) | F | 1.17 | 0.50 | 0.50 | 2.17 / 2.39 | 0.94 | 0.50 |
| small ontology-144.ttl (1000 + 250 inferred) | G | 1.86 | 1.24 | 0.67 | 3.72 / 7.20 | 1.49 | 1.24 |
| small ontology-144.ttl (1000 + 250 inferred) | G-inline | 1.48 | 1.32 | 0.66 | 3.46 / 7.49 | 1.18 | 1.32 |
| small ontology-144.ttl (1000 + 250 inferred) | H | 1.30 | 0.60 | 0.54 | 2.51 / 2.68 | 1.04 | 0.60 |
| medium mixed-159.ttl (8881 + 2857 inferred) | A | 9.56 | 3.93 | 4.26 | 20.1 / 25.3 | 0.81 | 0.44 |
| medium mixed-159.ttl (8881 + 2857 inferred) | F | 10.1 | 5.00 | 5.22 | 22.6 / 28.9 | 0.86 | 0.56 |
| medium mixed-159.ttl (8881 + 2857 inferred) | G | 16.6 | 14.4 | 6.65 | 41.5 / 59.5 | 1.41 | 1.63 |
| medium mixed-159.ttl (8881 + 2857 inferred) | G-inline | 13.4 | 11.7 | 6.28 | 32.3 / 49.4 | 1.14 | 1.32 |
| medium mixed-159.ttl (8881 + 2857 inferred) | H | 11.6 | 6.36 | 5.64 | 25.1 / 32.1 | 0.99 | 0.72 |
| large document-50k.ttl (49260 + 12671 inferred) | A | 48.2 | 32.9 | 32.0 | 116 / 130 | 0.78 | 0.67 |
| large document-50k.ttl (49260 + 12671 inferred) | F | 52.6 | 31.4 | 33.5 | 116 / 151 | 0.85 | 0.64 |
| large document-50k.ttl (49260 + 12671 inferred) | G | 75.7 | 70.7 | 38.3 | 187 / 241 | 1.22 | 1.44 |
| large document-50k.ttl (49260 + 12671 inferred) | G-inline | 61.5 | 54.3 | 35.6 | 157 / 179 | 0.99 | 1.10 |
| large document-50k.ttl (49260 + 12671 inferred) | H | 66.6 | 40.5 | 40.1 | 146 / 181 | 1.08 | 0.82 |

Reload relative to A:

| variant | small (1k) | medium (9k) | large (50k) | add µs per quad | remove µs per quad |
| --- | ---: | ---: | ---: | ---: | ---: |
| A | 1.00× | 1.00× | 1.00× | 0.44–0.67 | 0.78–0.83 |
| F | 1.10× | 1.12× | 1.00× | 0.50–0.64 | 0.85–0.94 |
| G | 1.89× | 2.06× | 1.61× | 1.24–1.63 | 1.22–1.49 |
| G-inline | 1.76× | 1.61× | 1.35× | 1.10–1.32 | 0.99–1.18 |
| H | 1.27× | 1.25× | 1.26× | 0.60–0.82 | 0.99–1.08 |

#### Index per pattern

| pattern | A: GSPO, GPOS, GOSP | F: GSPO, GPOS, SPOG | G: SPOG, GPOS, POSG, OSPG | G-inline: SPOG (inline leaf), GPOS, POSG (inline leaf), OSPG (inline leaf) | H: GSPO, GPOS, GOSP, SPOG |
| --- | --- | --- | --- | --- | --- |
| (?,?,?,?) | GSPO | GSPO | SPOG | SPOG | GSPO |
| (s,?,?,?) | GSPO, iterates G | SPOG | SPOG | SPOG | SPOG |
| (?,p,?,?) | GPOS, iterates G | GPOS, iterates G | POSG | POSG | GPOS, iterates G |
| (s,p,?,?) | GSPO, iterates G | SPOG | SPOG | SPOG | SPOG |
| (?,?,o,?) | GOSP, iterates G | GPOS, iterates GP | OSPG | OSPG | GOSP, iterates G |
| (s,?,o,?) | GOSP, iterates G | SPOG, iterates P | OSPG | OSPG | SPOG, iterates P |
| (?,p,o,?) | GPOS, iterates G | GPOS, iterates G | POSG | POSG | GPOS, iterates G |
| (s,p,o,?) | GSPO, iterates G | SPOG | SPOG | SPOG | SPOG |
| (?,?,?,g) | GSPO | GSPO | GPOS | GPOS | GSPO |
| (s,?,?,g) | GSPO | GSPO | SPOG, iterates PO | SPOG, iterates PO | GSPO |
| (?,p,?,g) | GPOS | GPOS | GPOS | GPOS | GPOS |
| (s,p,?,g) | GSPO | GSPO | SPOG, iterates O | SPOG, iterates O | GSPO |
| (?,?,o,g) | GOSP | GPOS, iterates P | GPOS, iterates P | GPOS, iterates P | GOSP |
| (s,?,o,g) | GOSP | GSPO, iterates P | OSPG, iterates P | OSPG, iterates P | GOSP |
| (?,p,o,g) | GPOS | GPOS | GPOS | GPOS | GPOS |
| (s,p,o,g) | GSPO | GSPO | SPOG | SPOG | GSPO |

#### Reads of every pattern

| pattern | results (median) | A µs | F µs | G µs | G-inline µs | H µs |
| --- | ---: | --- | --- | --- | --- | --- |
| (?,?,?,?) | 582,173 | 93,486 / 108,622 | 94,629 / 99,802 | 109,399 / 118,472 | 98,977 / 108,768 | 94,358 / 116,172 |
| (s,?,?,?) | 5 | 51.6 / 79.7 | 3.10 / 3.73 | 2.95 / 3.59 | 2.88 / 3.76 | 3.21 / 4.21 |
| (?,p,?,?) | 44,042 | 4,682 / 19,896 | 4,935 / 19,658 | 7,366 / 32,483 | 5,020 / 23,777 | 4,988 / 19,895 |
| (s,p,?,?) | 1 | 52.0 / 77.4 | 2.34 / 2.99 | 2.39 / 3.03 | 2.20 / 3.08 | 2.49 / 3.97 |
| (?,?,o,?) | 22 | 85.3 / 5,424 | 185 / 3,517 | 18.3 / 6,054 | 13.2 / 4,860 | 90.0 / 5,472 |
| (s,?,o,?) | 1 | 53.4 / 85.9 | 2.84 / 4.23 | 2.61 / 3.58 | 2.53 / 3.74 | 3.15 / 4.77 |
| (?,p,o,?) | 22 | 76.7 / 3,325 | 55.1 / 3,174 | 13.2 / 5,209 | 6.59 / 3,906 | 77.7 / 3,421 |
| (s,p,o,?) | 1 | 52.7 / 79.9 | 2.46 / 3.23 | 2.72 / 3.64 | 2.54 / 3.41 | 2.80 / 4.19 |
| (?,?,?,g) | 644 | 78.1 / 139 | 73.7 / 132 | 69.4 / 118 | 67.2 / 120 | 78.3 / 212 |
| (s,?,?,g) | 4 | 2.25 / 3.35 | 2.45 / 3.12 | 3.16 / 4.08 | 2.73 / 3.89 | 2.74 / 4.35 |
| (?,p,?,g) | 985 | 105 / 892 | 104 / 879 | 111 / 893 | 106 / 890 | 107 / 890 |
| (s,p,?,g) | 1 | 2.01 / 2.92 | 1.99 / 2.66 | 2.40 / 3.06 | 2.14 / 3.06 | 2.27 / 3.53 |
| (?,?,o,g) | 1 | 2.95 / 80.9 | 3.86 / 48.2 | 4.58 / 43.8 | 4.79 / 76.8 | 3.19 / 116 |
| (s,?,o,g) | 1 | 1.83 / 2.99 | 2.12 / 2.98 | 2.46 / 3.37 | 2.36 / 4.00 | 1.95 / 3.93 |
| (?,p,o,g) | 1 | 2.28 / 52.4 | 1.65 / 25.8 | 1.93 / 31.2 | 2.10 / 30.4 | 2.39 / 56.9 |
| (s,p,o,g) | 1 | 1.87 / 2.98 | 1.32 / 2.06 | 1.75 / 2.80 | 1.85 / 3.14 | 2.07 / 3.68 |
| (?,rdf:type,C,?) | 28 | 58.6 / 81.9 | 56.2 / 72.7 | 11.2 / 20.3 | 5.11 / 9.07 | 59.1 / 91.6 |
| (?,rdf:type,C,g) | 1 | 1.05 / 1.61 | 1.01 / 1.42 | 1.39 / 2.30 | 1.35 / 2.31 | 1.08 / 1.93 |

#### countQuads of every pattern

| pattern | results (median) | A µs | F µs | G µs | G-inline µs | H µs |
| --- | ---: | --- | --- | --- | --- | --- |
| count (?,?,?,?) | 582,173 | 0.25 / 0.38 | 0.22 / 0.89 | 0.28 / 0.91 | 0.40 / 0.71 | 0.33 / 1.02 |
| count (s,?,?,?) | 5 | 48.0 / 76.3 | 1.95 / 2.42 | 1.96 / 2.52 | 1.74 / 2.23 | 1.87 / 2.36 |
| count (?,p,?,?) | 44,042 | 745 / 1,858 | 706 / 1,770 | 2,296 / 6,516 | 1,042 / 2,451 | 710 / 1,771 |
| count (s,p,?,?) | 1 | 46.6 / 71.4 | 1.97 / 2.44 | 1.95 / 2.55 | 1.79 / 2.31 | 1.98 / 2.71 |
| count (?,?,o,?) | 22 | 66.9 / 1,096 | 131 / 166 | 10.2 / 1,461 | 6.87 / 782 | 68.1 / 1,079 |
| count (s,?,o,?) | 1 | 42.1 / 63.2 | 1.76 / 2.91 | 1.97 / 2.98 | 1.76 / 2.72 | 2.54 / 3.37 |
| count (?,p,o,?) | 22 | 52.4 / 77.6 | 36.4 / 53.9 | 4.75 / 688 | 2.22 / 284 | 52.2 / 79.4 |
| count (s,p,o,?) | 1 | 44.5 / 64.5 | 1.21 / 2.08 | 2.16 / 2.89 | 1.94 / 2.60 | 1.90 / 2.81 |
| count (?,?,?,g) | 644 | 15.3 / 32.9 | 15.2 / 29.1 | 12.5 / 31.1 | 11.2 / 24.1 | 15.0 / 29.1 |
| count (s,?,?,g) | 4 | 1.12 / 1.61 | 1.54 / 2.26 | 2.03 / 2.71 | 1.75 / 2.30 | 1.72 / 2.39 |
| count (?,p,?,g) | 985 | 18.1 / 84.0 | 16.1 / 77.6 | 19.3 / 108 | 17.8 / 79.9 | 17.1 / 79.1 |
| count (s,p,?,g) | 1 | 0.94 / 1.40 | 1.40 / 1.99 | 1.65 / 2.18 | 1.45 / 1.97 | 1.58 / 2.13 |
| count (?,?,o,g) | 1 | 1.37 / 10.1 | 1.35 / 2.56 | 2.39 / 4.36 | 2.33 / 4.41 | 1.70 / 10.5 |
| count (s,?,o,g) | 1 | 0.85 / 1.45 | 0.79 / 1.11 | 1.39 / 1.98 | 1.14 / 1.70 | 1.17 / 1.95 |
| count (?,p,o,g) | 1 | 0.74 / 1.05 | 0.43 / 0.57 | 0.45 / 0.71 | 0.44 / 0.58 | 0.73 / 1.14 |
| count (s,p,o,g) | 1 | 0.69 / 1.03 | 0.33 / 0.46 | 0.52 / 0.83 | 0.56 / 0.77 | 1.15 / 1.55 |
| count (?,rdf:type,C,?) | 28 | 47.5 / 57.4 | 43.1 / 54.4 | 4.29 / 7.97 | 1.14 / 1.61 | 47.4 / 58.0 |
| count (?,rdf:type,C,g) | 1 | 0.63 / 1.00 | 0.60 / 0.98 | 0.88 / 1.73 | 0.78 / 1.69 | 0.66 / 1.07 |

#### Counting

| count | value | A µs | F µs | G µs | G-inline µs | H µs |
| --- | ---: | --- | --- | --- | --- | --- |
| store.size | 582,173 | 2.39 / 3.25 | 2.25 / 3.06 | 2.55 / 4.02 | 2.21 / 3.54 | 2.14 / 2.80 |
| countQuads(?,?,?,?) | 582,173 | 0.65 / 1.59 | 0.69 / 1.26 | 0.84 / 1.60 | 0.66 / 1.52 | 0.67 / 1.21 |
| countQuads(?,rdf:type,?,?) | 243,425 | 927 / 1,098 | 850 / 955 | 6,510 / 7,439 | 1,963 / 2,986 | 871 / 1,087 |
| sum of countQuads(?,?,?,g) over the workspace graph (209 graphs, the view's size) | 444,882 | 10,632 / 13,624 | 10,509 / 12,646 | 8,274 / 9,401 | 7,199 / 8,331 | 9,943 / 10,805 |

#### Unions restricted to a set of graphs

| pattern | results (median) | A µs | F µs | G µs | G-inline µs | H µs |
| --- | ---: | --- | --- | --- | --- | --- |
| (s,?,?,?) over the workspace graph (209 graphs), filtered | 4 | 51.4 / 77.7 | 3.37 / 4.18 | 3.42 / 4.36 | 3.15 / 3.91 | 3.52 / 4.57 |
| (s,?,?,?) over the workspace graph (209 graphs), per-graph | 4 | 59.7 / 65.4 | 68.0 / 81.7 | 110 / 120 | 98.1 / 110 | 69.0 / 88.8 |
| (s,p,?,?) over the workspace graph (209 graphs), filtered | 1 | 36.1 / 43.6 | 1.98 / 2.58 | 1.99 / 3.03 | 1.74 / 2.70 | 2.14 / 3.03 |
| (s,p,?,?) over the workspace graph (209 graphs), per-graph | 1 | 58.6 / 63.7 | 61.7 / 68.2 | 67.6 / 75.7 | 62.5 / 68.9 | 62.1 / 73.2 |
| (?,p,o,?) over the workspace graph (209 graphs), filtered | 22 | 72.7 / 3,505 | 72.3 / 3,541 | 14.8 / 5,669 | 7.16 / 4,270 | 75.1 / 3,639 |
| (?,p,o,?) over the workspace graph (209 graphs), per-graph | 22 | 113 / 1,956 | 115 / 1,940 | 122 / 2,015 | 118 / 1,997 | 112 / 1,964 |
| (?,rdf:type,C,?) over the workspace graph (209 graphs), filtered | 26 | 56.2 / 75.2 | 56.2 / 79.2 | 11.3 / 22.6 | 5.06 / 10.1 | 56.0 / 71.0 |
| (?,rdf:type,C,?) over the workspace graph (209 graphs), per-graph | 26 | 79.3 / 93.6 | 78.6 / 93.0 | 85.0 / 126 | 83.2 / 99.7 | 78.1 / 90.6 |
| (s,?,?,?) over every graph (412 graphs), filtered | 5 | 52.4 / 80.0 | 3.25 / 4.04 | 3.29 / 4.44 | 2.92 / 3.93 | 3.23 / 4.27 |
| (s,?,?,?) over every graph (412 graphs), per-graph | 5 | 127 / 160 | 144 / 178 | 214 / 248 | 188 / 216 | 143 / 184 |
| (s,p,?,?) over every graph (412 graphs), filtered | 1 | 35.5 / 48.2 | 2.09 / 2.79 | 1.85 / 2.84 | 1.65 / 2.55 | 2.07 / 2.94 |
| (s,p,?,?) over every graph (412 graphs), per-graph | 1 | 124 / 147 | 133 / 160 | 132 / 155 | 123 / 175 | 131 / 157 |
| (?,p,o,?) over every graph (412 graphs), filtered | 17 | 68.3 / 3,507 | 68.0 / 3,536 | 11.5 / 5,676 | 6.55 / 4,277 | 66.2 / 3,516 |
| (?,p,o,?) over every graph (412 graphs), per-graph | 17 | 184 / 3,405 | 185 / 3,425 | 191 / 3,479 | 192 / 3,521 | 185 / 3,414 |
| (?,rdf:type,C,?) over every graph (412 graphs), filtered | 28 | 57.4 / 82.2 | 57.6 / 82.6 | 10.6 / 22.3 | 5.16 / 11.5 | 57.0 / 73.3 |
| (?,rdf:type,C,?) over every graph (412 graphs), per-graph | 28 | 145 / 168 | 145 / 167 | 153 / 177 | 152 / 189 | 145 / 166 |

#### SPARQL

| query | source | results (median) | A ms | F ms | G ms | G-inline ms | H ms |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| incoming links: SELECT ?s ?p WHERE { ?s ?p <iri> } | asSource() (match only, as Mentor) | 2 | 0.94 / 69.3 | 1.37 / 64.5 | 0.84 / 71.3 | 0.88 / 68.3 | 0.97 / 69.7 |
| incoming links: SELECT ?s ?p WHERE { ?s ?p <iri> } | asSource() + countQuads | 2 | 0.87 / 61.7 | 1.27 / 59.8 | 0.74 / 65.0 | 0.67 / 59.8 | 0.88 / 62.5 |
| instances and their incoming links: SELECT * WHERE { ?x a <C> . ?s ?p ?x } LIMIT 1000 | asSource() (match only, as Mentor) | 41 | 112 / 119 | 121 / 131 | 121 / 134 | 109 / 114 | 111 / 116 |
| instances and their incoming links: SELECT * WHERE { ?x a <C> . ?s ?p ?x } LIMIT 1000 | asSource() + countQuads | 41 | 5.50 / 8.43 | 14.7 / 25.7 | 1.99 / 2.89 | 1.96 / 3.21 | 5.39 / 8.66 |

#### Target resolution and workspace pass

| data | pairs | median ms | p90 ms | vs. A (median) |
| --- | ---: | ---: | ---: | --- |
| A | 246,817 | 3,331 | 4,667 | 1.00× |
| F | 246,817 | 97.7 | 164 | 0.03× |
| G | 246,817 | 106 | 127 | 0.03× |
| G-inline | 246,817 | 97.3 | 117 | 0.03× |
| H | 246,817 | 99.3 | 138 | 0.03× |
| union index (spike reference) | 246,817 | 80.0 | 95.9 | 0.02× |

| data | results | median ms | p90 ms | vs. A (median) |
| --- | ---: | ---: | ---: | --- |
| A | 41,879 | 15,629 | 16,825 | 1.00× |
| F | 41,879 | 3,135 | 3,708 | 0.20× |
| G | 41,879 | 3,356 | 3,741 | 0.21× |
| G-inline | 41,879 | 3,111 | 3,490 | 0.20× |
| H | 41,879 | 3,197 | 3,944 | 0.20× |
| union index (spike reference) | 41,879 | 3,036 | 3,440 | 0.19× |

#### Verdict per layout

"Slower than A" means a median at least 1.25× A's and at least 0.5 µs more, over the reads and counts of all 16 patterns and `rdf:type`. H answers its two "slower" counts from the same GSPO index as A, so differences under about 0.7 µs are within the noise of this measurement.

| | A | F | G | G-inline | H |
| --- | --- | --- | --- | --- | --- |
| store memory ≤ +35 % | yes | yes (+4 %) | no (+53 %) | yes (−6 %) | no (+44 %) |
| load ≤ 1.35× | yes | yes (1.03×) | yes (1.26×) | yes (1.16×) | yes (1.10×) |
| reload ≤ 1.35× (1k / 9k / 50k) | yes | yes (1.10 / 1.12 / 1.00) | no (1.89 / 2.06 / 1.61) | no (1.76 / 1.61 / 1.35) | yes (1.27 / 1.25 / 1.26) |
| every pattern without a scan or loop | no: 7 patterns iterate all 412 graphs | no: `(?,p,?)`, `(?,p,o)` iterate graphs, `(?,?,o)` graphs and predicates, `(s,?,o,…)` and `(?,?,o,g)` predicates | no graph or store scan; `(?,?,o,g)` and `(s,?,o,g)` iterate predicates, `(s,?,?,g)` and `(s,p,?,g)` the subject's statements in all graphs | as G | no: `(?,p,?)`, `(?,p,o)`, `(?,?,o)` iterate graphs; `(s,?,o,?)` predicates |
| patterns slower than A | – | 3: `(?,?,o,?)` read 185 vs 85 µs and count 131 vs 67 µs, `(?,?,o,g)` read 3.9 vs 3.0 µs | 9, the largest `(?,p,?,?)` read 7.4 vs 4.7 ms and count 2.3 vs 0.7 ms | 6: `(?,p,?,?)` count 1.04 vs 0.75 ms, `(?,?,o,g)` read 4.8 vs 3.0 µs and count 2.3 vs 1.4 µs, `(s,?,o,g)` read 2.4 vs 1.8 µs, `(s,?,?,g)` and `(s,p,?,g)` counts +0.5–0.6 µs | 2 counts, +0.6 µs, same index as A (noise) |
| union reads `(s,…)` / `(?,p,o)` / `(?,rdf:type,C)`, µs | 52 / 77 / 59 | 2.3–3.1 / 55 / 56 | 2.4–3.0 / 13 / 11 | 2.2–2.9 / 6.6 / 5.1 | 2.5–3.2 / 78 / 59 |
| target resolution / workspace pass | 3,331 ms / 15.6 s | 98 ms / 3.14 s | 106 ms / 3.36 s | 97 ms / 3.11 s | 99 ms / 3.20 s |
| SPARQL join with `countQuads` | 5.5 ms | 14.7 ms | 2.0 ms | 2.0 ms | 5.4 ms |

## How to rerun

From a checkout of this branch with installed dependencies, add the spike's packages without saving them:

```sh
npm install --no-save shacl-engine@1.1.6 rdf-validate-shacl@0.7.0 @zazuko/env@3.0.6 <mentor-rdf 2.9.0-iri-shapes.6 tarball>
for entry in index-layouts-memory index-layouts-timing; do
  node_modules/.bin/esbuild perf/$entry.ts --bundle --platform=node --format=cjs \
    --loader:.ttl=text --alias:vscode=./src/utilities/mocks/vscode.ts --outfile=/tmp/$entry.js
done
ELECTRON=/usr/share/code/code   # VS Code's binary
# memory: one process per variant (about 40 s each)
for variant in A B C D E F G G-sorted G-record G-sorted-all; do
  PERF_VARIANTS=$variant ELECTRON_RUN_AS_NODE=1 $ELECTRON --expose-gc /tmp/index-layouts-memory.js
done
# timings: one process per group of sections, one after another (A-G: about 50 min in all)
for sections in plans,load lookups,counts restricted sparql targets,pass reload; do
  PERF_SECTIONS=$sections ELECTRON_RUN_AS_NODE=1 $ELECTRON --expose-gc /tmp/index-layouts-timing.js
done
# compact structures: the same with PERF_VARIANTS=A,E,G,G-sorted,G-sorted-all
# round 3: verify the prototype against A, then memory and timings with PERF_VARIANTS=A,F,G,G-inline,H
# (sections plans,load insert,lookups,counts restricted sparql targets,pass reload; about 30 min)
node_modules/.bin/esbuild perf/index-layouts-verification.ts --bundle --platform=node --format=cjs \
  --loader:.ttl=text --alias:vscode=./src/utilities/mocks/vscode.ts --outfile=/tmp/index-layouts-verification.js
PERF_VARIANTS=G-inline,H ELECTRON_RUN_AS_NODE=1 $ELECTRON --expose-gc /tmp/index-layouts-verification.js
```

Settings: `PERF_VARIANTS` (A–H by default; the compact variants are run only when named), `PERF_SECTIONS`, `PERF_ROUNDS` (20), `PERF_WARMUP_ROUNDS` (3), `PERF_WORKSPACE_FILES` (200), `PERF_LOOKUP_CASES` (50), `PERF_FULL_SCAN_CASES` (2), `PERF_SPARQL_CASES` (10). Harness: `perf/index-layout-variant.ts` (layouts, structures, index plans), `perf/index-layout-workspace.ts` (loaded store per layout, reload), `perf/index-layout-lookups.ts` (sampled patterns), `perf/index-layout-sparql.ts`, the prototype `perf/inline-leaf-nested-map-index.ts`, and the entries `perf/index-layouts-memory.ts`, `perf/index-layouts-timing.ts` and `perf/index-layouts-verification.ts`.

## Shortcuts that could flatter a result

- **Every lookup hits:** terms come from existing statements, so lookups that miss are not measured. On nested Maps a miss stops at the first absent key. On sorted blocks it takes a binary search.
- **One graph per statement:** the generated files share no statements, so a graph-last leaf holds a single graph almost everywhere. Workspaces that copy statements across files (imports, generated copies) would make graph-last leaves larger, and per-graph filtering at the leaf costlier.
- **Reload re-adds the same terms:** the dictionary does not grow, and sorted blocks need no new term labels. A real edit that introduces new terms adds a dictionary insert, and for sorted blocks possibly a relabel of the term order. The load section, which brings in every term, includes both.
- **Memory is the store's share only:** terms that other objects also reference are not counted to the store. That is the same for every variant. Electron with `ELECTRON_RUN_AS_NODE` is not the extension host: it has the same V8 and pointer compression, but no other extensions' heap.
- **Workspace graph view:** its `size` is cached per store version, so the workspace pass pays the per-graph recount at most once (in warm-up). The "Counting" table shows what a recount costs per layout. D takes 6 s.
- **Workspace pass:** this is the spike's union pass through a graph-filtered view, not Mentor's current per-document validation.
- **SPARQL:** only two query shapes, with the inference graphs included. Mentor's filtered source (`createFilteredSource`, inference off) was not measured.
- **Load timing:** a discarded pipeline stays reachable through the mocked VS Code event registrations, so after each run the harness drops its store and document contexts. GC is forced before each run, outside the timed span. Without this, the first attempt ran out of the 4 GB heap.
- **The inline-leaf index is a prototype:** reads, counts, add and remove are verified against A on the corpus, and term enumeration against rdf-stores' nested Maps. It leaves quoted triple filtering to the store, so with it the store filters quoted-triple patterns after the lookup (the corpus has none). The corpus holds 26,332 statements in two or more graphs. A workspace that repeats many statements across files keeps more Set leaves, and its memory then moves towards G's.
- **Structure per index:** the counter in `indexConstructor` relies on rdf-stores constructing indexes in combination order. That is checked for every store, but it is not a documented contract.

## Surprises

- Storing the graph inline in the last level removes almost all of the graph-last cost: G-inline's four indexes (208 MB) hold less than A's three (221 MB). G needs 339 MB with a one-entry Map per statement.
- Graph-last nested-Map indexes are the expensive ones: OSPG holds 116 MB and POSG 70 MB, against 38 MB for GPOS, because almost every (s,p,o) path ends in its own one-entry Map of graphs. G's four indexes cost +53 %, B's +71 %.
- Sorted blocks make a four-index store smaller than today's three-index one (G-sorted 101 MB against A's 221 MB). `heapUsed` leaves their Int32Array backing stores out entirely, and in Electron so does `arrayBuffers` (only `external` counts them): a heap-only reading put G-sorted at 16 MB on the 12-file corpus.
- On A, a union read costs a flat 50–57 µs even when it finds one statement (the fan-out over 412 graphs); a graph-free index answers it in 2.5–3.5 µs.
- Mentor's per-graph `(s,?,?)` and `(s,p,?)` loops cost 137–226 µs per lookup over 412 graphs in every nested-Map layout. One unbound read filtered by a graph set takes 1.5–3.5 µs with a graph-free index (35–51 µs on A). On B, C and D the per-graph `(?,p,o)` loop has a p90 of 0.9 s, because `(?,p,o,g)` there walks POSG over all subjects.
- `countQuads(?,rdf:type,?,?)`: 0.9 ms on A, 5–7 ms with a graph-last nested-Map POSG (it sums leaf sizes), 12–15 µs with sorted blocks.
- D's `(?,?,?,g)` takes 42 ms (a store scan), so its load is 3.85× and a small reload 89× A. Recounting the workspace graph's size (sum of per-graph counts) takes 6 s on D.
- Mentor's `asSource()` has no `countQuads`, which costs every SPARQL join a second read per pattern (20–55× on the join query), whatever the layout.
- In Electron, A's spike figures are lower than the spike's on system Node: target resolution 3.35–3.46 s against 4.16 s, workspace pass 15.4–16.4 s against 18.0 s. The ratios match the spike's.
- Run-to-run drift between the two timing runs is about 10 % on A's absolute times (load 1,415 against 1,559 ms; reload of the 50k document 107 against 127 ms). The ratios to A agree to within about 0.1.
