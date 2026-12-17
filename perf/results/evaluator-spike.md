# Evaluator spike

Which SHACL engine passes the criteria under Mentor's validation layer, measured for faubulous/mentor#11 (map faubulous/mentor#1; criteria and rule from faubulous/mentor#9, baseline faubulous/mentor#4).
Measured on the local branch `perf/evaluator-spike` (based on `perf/shacl-baseline`, 91eaf784), mentor-rdf 2.9.0-iri-shapes.6, shacl-engine 1.1.6, rdf-validate-shacl 0.7.0 with @zazuko/env 3.0.6, 2026-12-17.

## Outcome

| criterion | shacl-engine 1.1.6 | rdf-validate-shacl 0.7.0 |
| --- | --- | --- |
| 1. 98 W3C Core tests through the layer | 98/98, pass | 98/98, pass |
| 2. typical edit, 50k document, presets (median ≤ 20 ms) | 11.6 / 13.6 ms (median / p90), pass | 0.94 / 1.60 ms, pass |
| 3. 200-file workspace pass ≤ indexing (1,264 ms) | 17,489 / 17,777 ms (13.8×), fail | 55,937 / 57,665 ms (44×), fail |
| 4. results ≤ 10 % of the index (615 MB) | 6.8 MB (1.1 %), pass | 4.5 MB (0.7 %), pass |

**Rule (#9): neither engine passes all criteria → Mentor writes its own evaluator.** rdf-validate-shacl would also need the released cycle guard for zazuko/rdf-validate-shacl#43; the W3C corpus has no `rdfs:subClassOf` cycle, the generated corpus has one per generated ontology (`ex:Class0 rdfs:subClassOf ex:Class0`), which the spike never hands to rdf-validate-shacl's own subclass traversal (the layer resolves targets and the presets use no `sh:class`).

With the removable overhead of the prototype gone (section 6), shacl-engine still takes 3.4 s for the workspace pass, 2.7× indexing; validating the whole workspace graph in one call takes 3.9 s. The miss is in the engine's cost per (shape, focus node), about 14 µs, against at most about 4 µs that the criterion allows for the 246,817 pairs of the presets.

## What was built

A throwaway layer in `perf/validation-layer/`, used by both engines in the same way:

- **Workspace graph** (`WorkspaceGraphView`): the asserted statements of the loaded documents and the framework vocabularies (rdf, rdfa, rdfs, owl, sh, skos, sparql, xsd, loaded without inference), read from Mentor's store with one lookup per pattern over all graphs, filtered by a set of graph URIs. No inferred statements, no shapes graphs.
- **Target resolution** (`TargetResolver`): `sh:targetClass` with `rdfs:subClassOf*` read from the data (cycle-safe), implicit class targets, `sh:targetNode`, `sh:targetSubjectsOf`/`sh:targetObjectsOf`, restricted to the subjects a document describes (target nodes optionally also when undescribed); `sh:target` is reported as unsupported.
- **Recording view** (`RecordingDataset`): every `match(s, p, o)`, `has` and full iteration is recorded per (shape, focus node) pair, matches that find nothing included. Asking the size of the whole graph is recorded as an emptiness check (see Surprises).
- **Per-pair engine calls**: shacl-engine `validate({ dataset, terms: [focusNode] }, [{ terms: [shape] }])` with the data's `rdfs:subClassOf` statements added to the shapes dataset; rdf-validate-shacl `validateNode(data, focusNode, shape)`, report and node-check counters reset before each call (the validator accumulates both otherwise).
- **Compact results**: focus node, path, value, shape, constraint component, severity, message as strings; IRIs share the store's strings.
- **Incremental update** (`ValidationLayer.applyChange`): the pairs whose recorded patterns match an added or removed statement (8 pattern lookups per statement), the nodes of changed statements retargeted; a hierarchy change recomputes the targeted classes, retargets every focus node and instance of a targeted class, and, for shacl-engine, rebuilds the engine and validates every pair again (its reads of the hierarchy go to the shapes graph and are not recorded).

## Method

esbuild bundles, plain node with `--expose-gc --max-old-space-size=8192`, 3 warm-up + 20 measured rounds (40 edits), variants interleaved with the order rotating per round, median and p90 by nearest rank. Corpus and presets as in `shacl-baseline.md` (200 files, 392,541 triples; the 50k document is the mixed one with 49,260 statements, loaded as an extra file). The memory section ran once per engine in its own process (in one process the first engine's numbers absorbed allocations of the second); the edit section ran again after the emptiness check was changed (section 5). No section ran concurrently with another measurement.

## How to rerun

From a checkout of this branch with installed dependencies, add the engines without saving them:

```sh
npm install --no-save shacl-engine@1.1.6 rdf-validate-shacl@0.7.0 @zazuko/env@3.0.6 <mentor-rdf 2.9.0-iri-shapes.6 tarball>
for entry in evaluator-spike-w3c evaluator-spike-timing evaluator-spike-overhead; do
  node_modules/.bin/esbuild perf/$entry.ts --bundle --platform=node --format=cjs \
    --loader:.ttl=text --alias:vscode=./src/utilities/mocks/vscode.ts --outfile=/tmp/$entry.js
done
node /tmp/evaluator-spike-w3c.js                                                      # 3 min
node --expose-gc --max-old-space-size=8192 /tmp/evaluator-spike-timing.js             # about 75 min
node --expose-gc --max-old-space-size=8192 /tmp/evaluator-spike-overhead.js           # about 25 min
```

`PERF_SECTIONS` (workspace, memory, document, recompile, edits) and `PERF_ENGINES` select parts of the timing entry; `PERF_W3C_MANIFEST` points to another copy of the Core manifest.

## Results

### Machine

- CPU: 13th Gen Intel(R) Core(TM) i9-13900H (20 logical cores)
- Memory: 31 GB, OS: Linux 7.3.7-200.fc44.x86_64
- Node: v24.22.3 (V8 13.6.233.17-node.63), flags: --expose-gc --max-old-space-size=8192

### 0. W3C SHACL 1.0 Core through the layer

98 tests; tests with an `rdfs:subClassOf` cycle: 0

| engine | undescribed target nodes | passed | results | nested `match` calls on results (bypass the recorder) | recorded patterns | incremental checks | incremental mismatches |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| shacl-engine 1.1.6 | included | 98/98 | 213 | 0 | 4267 | 5514 | 0 |
| shacl-engine 1.1.6 | left out | 70/98 | 156 | 0 | 4241 | 5514 | 21 |
| rdf-validate-shacl 0.7.0 | included | 98/98 | 213 | 0 | 4232 | 5514 | 0 |
| rdf-validate-shacl 0.7.0 | left out | 70/98 | 156 | 0 | 4215 | 5514 | 21 |

- "included": target nodes are focus nodes even when no document describes them, as SHACL requires; "left out": strictly the resources a document describes. With that policy 28 tests fail (target nodes that are literals or only objects, e.g. `core/node/datatype-001`, `core/misc/message-001`, `core/path/path-complex-001`); the full list is in the output of the W3C entry. #5's placement rule needs a home for such target nodes (e.g. the file declaring the shape).
- Incremental checks: for every test, up to 40 data statements in turn are removed and restored; after each change the incrementally updated results are compared with a full validation by a new engine. With target nodes included: 0 mismatches in 5,514 comparisons per engine (absence-dependent results such as `sh:minCount`, `sh:closed`, `sh:not`, `sh:class` included). With target nodes left out, the 21 mismatches are nodes whose last describing statement was removed: the prototype does not re-check description when retargeting.
- No engine read data past the recorder (0 `match` calls on returned views).

### 1. Workspace pass (200 files, presets 1.1.0, recording on)

| variant | pairs | results | total median ms | total p90 ms | hierarchy + engine build median ms | target resolution median ms | vs. indexing (median) | criterion ≤ indexing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| shacl-engine | 246,817 | 41,879 | 17,489 | 17,777 | 173 | 4,162 | 13.83× | fail |
| rdf-validate-shacl | 246,817 | 41,879 | 55,937 | 57,665 | 24.5 | 4,251 | 44.24× | fail |
| *indexing (parse + load + infer)* |  |  | 1,264 | 1,383 |  |  |  |  |

### Recorded patterns of a workspace pass

| engine | distinct patterns | pattern records | pattern shapes (s p o bound, - wildcard) |
| --- | ---: | ---: | --- |
| shacl-engine | 286,453 | 533,269 | `#emptiness`: 1, `s p -`: 286452 |
| rdf-validate-shacl | 286,452 | 286,452 | `s p -`: 286452 |

### 2. Memory (heap used after forced GC, one process per engine; index of the 200-file workspace: 615 MB)

| engine | results | engine build + targets MB | pairs + dependency records MB | compact results MB | results vs. index | criterion ≤ 10 % |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| shacl-engine | 41,879 | 255 | 121 | 6.76 | 1.1 % | pass |
| rdf-validate-shacl | 41,879 | 20.6 | 121 | 4.49 | 0.7 % | pass |

- "Engine build + targets" for shacl-engine is almost all the shapes dataset with the hierarchy: the presets plus 44,042 `rdfs:subClassOf` statements in an @zazuko/env dataset retain 251 MB (probe), 41 % of the index. rdf-validate-shacl needs no hierarchy copy.
- The pair table and the dependency records (286,452 patterns, 533,269 records for shacl-engine) retain 121 MB, 20 % of the index. Criterion 4 counts results only; the dependency records alone would not fit 10 %.

### 3. Full validation of the 50k document (engine built; baseline today: 413 ms)

| engine | variant | pairs | results | median ms | p90 ms | recording overhead (median) |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| shacl-engine | layer, recording on | 30,007 | 4,500 | 1,963 | 2,049 | 1.6 % |
| shacl-engine | layer, recording off | 30,007 | 4,500 | 1,932 | 2,058 |  |
| shacl-engine | engine alone (reference) |  | 4,500 | 353 | 379 |  |
| rdf-validate-shacl | layer, recording on | 30,007 | 4,500 | 6,546 | 6,695 | 4.0 % |
| rdf-validate-shacl | layer, recording off | 30,007 | 4,500 | 6,295 | 6,767 |  |
| rdf-validate-shacl | engine alone (reference) |  | 4,500 | 2,979 | 3,059 |  |

- "Engine alone" validates the document's own graph with the engine's target resolution, as today; the layer reads the whole workspace graph from the store (see section 6 for the split).

### 4. Rebuild after a hierarchy change (workspace graph with the 200 files and the 50k document)

| variant | subClassOf statements | read hierarchy median ms | layer target hierarchy median ms | rebuild median ms | rebuild p90 ms | compile all shapes median ms | first 50k validation after rebuild median ms | warm 50k validation median ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| shacl-engine, shapes + data hierarchy | 44,042 | 7.25 | 1.58 | 161 | 175 | 0.01 | 2,052 | 2,020 |
| shacl-engine, shapes only (control) | 0 | 0.00 | 1.59 | 0.59 | 0.67 | 0.01 | 1,999 | 1,990 |
| rdf-validate-shacl, shapes only | 0 | 0.00 | 1.62 | 6.54 | 15.0 | 0.00 | 6,533 | 6,472 |

### 5. Typical edit of one resource in the 50k document (whole workspace validated, presets 1.1.0)

| engine | edit | edits | pairs validated (median) | median ms | p90 ms | max ms | criterion ≤ 20 ms (median) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| shacl-engine | all | 40 | 2 | 11.6 | 13.6 | 19.8 | pass |
| shacl-engine | retype | 10 | 4 | 11.9 | 16.2 | 19.8 |  |
| shacl-engine | class | 10 | 3 | 12.2 | 13.6 | 17.9 |  |
| shacl-engine | concept | 10 | 2 | 11.7 | 12.4 | 16.7 |  |
| shacl-engine | instance | 10 | 0 | 0.17 | 0.19 | 0.21 |  |
| rdf-validate-shacl | all | 40 | 2 | 0.94 | 1.60 | 2.94 | pass |
| rdf-validate-shacl | retype | 10 | 4 | 1.57 | 1.77 | 2.94 |  |
| rdf-validate-shacl | class | 10 | 3 | 1.29 | 1.36 | 1.37 |  |
| rdf-validate-shacl | concept | 10 | 2 | 0.81 | 0.89 | 0.94 |  |
| rdf-validate-shacl | instance | 10 | 0 | 0.07 | 0.08 | 0.11 |  |

- shacl-engine: incremental vs. full validation after four edits left applied: 0 missing, 0 extra of 46383
- rdf-validate-shacl: incremental vs. full validation after four edits left applied: 0 missing, 0 extra of 46383
- shacl-engine's 11–12 ms on edits that validate pairs are one recount of the workspace view's size after the store changed (shacl-engine asks the data's size before every shape; the view counts per graph over the 400+ graphs of the store and caches until the store's version changes). Edits that validate no pair (instance edits) take 0.17 ms. An earlier run, in which the layer's own emptiness check paid that recount for whichever engine ran first in a round, gave 1.16 / 13.1 ms for shacl-engine and 1.26 / 13.4 ms for rdf-validate-shacl. With a graph-free index (section 6) the recount disappears.
- The edits validate 0–4 pairs; the dependency lookups and retargeting take well under 1 ms.

### 6. Where the layer's overhead comes from (shacl-engine unless named)

Variants interleaved as above. The union index (`UnionGraphIndex`) is a separate rdf-stores store with SPOG, POSG and OSPG indexes holding the workspace graph's 444,882 triples; built once in 1,063 ms, it retains 260 MB (probe), 42 % of the index.

#### A. The 50k document

| variant | pairs | results | median ms | p90 ms |
| --- | ---: | ---: | ---: | ---: |
| engine alone on the document graph (today, reference) |  | 4,500 | 373 | 387 |
| layer, per pair, store view, recording on | 30,007 | 4,500 | 2,154 | 2,186 |
| layer, per pair, union index, recording on | 30,007 | 4,500 | 407 | 432 |
| layer, per pair, union index, recording off | 30,007 | 4,500 | 378 | 392 |
| layer, one call per shape, union index | 30,007 | 4,500 | 366 | 383 |
| layer, one call per shape, union index, no compaction | 30,007 | 0 | 367 | 379 |
| target resolution only, store view | 30,007 |  | 507 | 536 |
| target resolution only, union index | 30,007 |  | 16.2 | 18.4 |
| rdf-validate-shacl: layer, per pair, union index, recording on | 30,007 | 4,500 | 3,629 | 3,727 |

#### B. The workspace pass (200 files)

| variant | pairs | results | median ms | p90 ms |
| --- | ---: | ---: | ---: | ---: |
| layer, per pair, store view, recording on (section 1) | 246,817 | 41,879 | 18,015 | 18,528 |
| layer, per pair, union index, recording on | 246,817 | 41,879 | 3,763 | 4,018 |
| layer, one call per shape, union index, targets per file | 246,817 | 41,879 | 3,400 | 3,669 |
| layer, one call per shape, union index, targets once | 246,817 | 41,879 | 3,377 | 5,578 |
| engine alone, one call on the union index (lower bound) |  | 46,804 | 3,894 | 4,491 |
| engine alone, one call on the store view |  | 46,804 | 17,798 | 19,663 |
| target resolution only, per file, union index | 246,817 |  | 219 | 240 |
| target resolution only, once, union index | 246,817 |  | 235 | 259 |

| part | 50k document | workspace pass | inherent to per-pair evaluation? |
| --- | --- | --- | --- |
| reading the workspace graph from Mentor's store (indexes start with the graph, so every lookup over all graphs visits 400+ graphs) | 2,154 → 407 ms | 18,015 → 3,763 ms | no: needs a graph-free index; the one used here costs 260 MB and 1.1 s to build |
| target resolution | 507 → 16 ms (same cause) | ≈4,200 (section 1) → 219 ms | no; per file vs. once makes no difference (219 vs. 235 ms) |
| one engine call per (shape, focus node) instead of per shape | 378 vs. 366 ms (+3 %) | 3,763 → 3,400 ms (−10 %, includes recording) | yes, for per-pair dependency records |
| recording | 407 vs. 378 ms (+8 %) | in the line above | yes |
| result compaction | 366 vs. 367 ms (none) | | yes, negligible |
| hierarchy + engine build | | 173 ms per pass (section 1), 161 ms per rebuild (section 4) | only for shacl-engine's hierarchy workaround |

- **Lower bound:** shacl-engine alone, one call over the whole workspace graph on the union index with the hierarchy in the shapes: 3,894 ms (46,804 results, it also validates the framework vocabularies' classes and properties); on the store view 17,798 ms.
- **Without the removable overhead** (union index, one call per shape, targets resolved once): 3,377 ms, 2.7× indexing (1,264 ms). Per pair (recording on) on the union index: 3,763 ms, 3.0×. Today's per-file validation of the baseline took 3,330 ms.
- **The miss is in the engine:** about 13.7 µs per (shape, focus node) on the union index. To finish 246,817 pairs within indexing, a pass may spend about 4.2 µs per pair after target resolution (219 ms, about 0.9 µs per pair). The presets' checks are mostly `sh:minCount` and `sh:nodeKind` inside `sh:or`, one or two index lookups each, so an evaluator that compiles shapes to direct index lookups may get there; that is an estimate, not measured.
- With the removable overhead gone shacl-engine passes criteria 1, 2 and 4 (results), and misses 3 by 2.7×; its hierarchy workaround costs 251 MB with @zazuko/env's dataset (a leaner dataset was not tried).
- rdf-validate-shacl on the union index takes 3,629 ms for the 50k document, 9× shacl-engine; 55 % of its profile is building report datasets (`@rdfjs/dataset` add and index), which every `validateNode` call does.

## Shortcuts that could flatter a result

- **The workspace graph view** filters graphs from one lookup over all graphs; the stock `store.getDataset(graphs)` iterates per graph and would be no faster. The union index of section 6 is a copy kept in sync by the layer only in the prototype; a triple asserted in two files is held once and removing it from one file removes it.
- **The emptiness key**: size reads of the whole graph are recorded as a dependency on emptiness, not on every statement. Correct for shacl-engine's use (skip an empty graph); without it every edit would validate every pair again.
- **Edits** are applied to the store directly (no parse, load or infer); the timing covers updating SHACL results only, as the budget defines. Inference graphs go stale but are not read.
- **Results are not placed** in files (#5, point 3), no diagnostics are published, no yielding between files.
- **Presets only:** no `sh:class`, so the class-hierarchy dependencies of rdf-validate-shacl and the rebuild-everything rule for shacl-engine are exercised in the W3C checks only. The synthetic shape sets of the baseline and the IRI check (`shx:iri`) were not measured.
- **Targets**: retargeting does not re-check whether a document still describes a node (21 W3C mismatches with the strict policy).

## Surprises

- shacl-engine asks the data's `size` before validating every shape, nested ones included (390,092 times for the 50k document). Through a plain recording view that is a read of the whole graph, and on the store view an uncached `size` iterates it: the first prototype took 35 ms per pair.
- Mentor's store answers lookups across all graphs in time proportional to the number of graphs (rdf-stores' default indexes start with the graph). This, not the engines or the recording, made the layer 5× slower than the engine alone, and it affects any reader of the workspace graph, the IRI check included.
- The dependency records of a workspace pass are all `(subject, predicate, -)` patterns for the presets.
- rdf-validate-shacl's per-node validation is slower than shacl-engine everywhere (3.6 s vs. 0.4 s for the 50k document on the union index) and passes the edit budget only because edits touch 0–4 pairs.
