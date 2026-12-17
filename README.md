# Mentor for Visual Studio Code
[![Website](https://img.shields.io/badge/website-mentor--vscode.dev-blue)](https://mentor-vscode.dev) [![License: GPL-V3](https://img.shields.io/badge/license-GPL3-brightgreen)](./LICENSE) [![Coverage](https://img.shields.io/endpoint?url=https://faubulous.github.io/mentor-vscode/coverage-badge.json)](https://faubulous.github.io/mentor-vscode/)

The developer friendly IDE for RDF knowledge graphs.

<img src="https://raw.githubusercontent.com/faubulous/mentor-vscode.dev/main/public/screenshots/window.png" alt="The Mentor extension showing the workspace explorer and the ontology definitions tree view.">

## Features:

- **Workspace Management**
  - Fast indexing, cross-file references, code lenses and quick navigation to definitions.
  - Settings panel to browse and manage all important Mentor settings.
  - Status bar items for index, validation and query status.
- **Content Navigation**
  - Browsable definition trees for RDFS / OWL / SHACL / SKOS
  - Structural reasoning and multilingual labels.
  - Describe IRIs and prefixed names against the connection of the current document.
- **Syntax Highlighting & Validation**
  - N-Triples / N-Quads / N3 / Turtle / TriG / RDF-XML, SPARQL and Datalog.
  - SHACL validation profiles with built-in presets for basic ontology and taxonomy hygiene.
  - Validate a single document, a profile or the entire workspace, on startup or on change.
  - SHACL reports and validation logs, extensible with custom user shapes.
- **Editing**
  - Repository wide auto-complete
  - Built in prefix.cc support for namespace lookups
  - Configurable formatting for Turtle and SPARQL documents
- **Refactoring**
  - Refactor prefixed names and IRIs
  - Auto-implement / sort / remove prefixes
  - Sort documents alphabetically, by type or semantically, clean up and inline blank nodes
  - Convert documents between N-Triples / N-Quads / Turtle / RDF-XML
- **Notebooks && SPARQL**
  - Built-in triple store for all files in the workspace.
  - Run queries against remote endpoints or workspace files.
  - Editable triple store profiles to adjust SPARQL queries and inferencing features.
  - Interactive notebooks with support for Markdown, RDF data and SPARQL queries.
- **Templating**
  - Support for the [Triplate](https://triplate.dev) templating language.
  - Create, execute and preview templates for SPARQL queries and RDF data.
- **Collaboration**
  - Runs in the browser (e.g. [`vscode.dev`](https://vscode.dev)), supports editing GitHub repositories and live collaboration.

## News

### Version 0.7.2: Security Updates and Bug Fixes
- **Security:** the glob patterns of the workspace index and SHACL validation are matched with minimatch instead of picomatch, which has an unfixed denial-of-service advisory ([GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)); minimatch and semver were updated for [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w) and [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6), and the build and test tools for critical advisories in vite and cross-spawn. Vulnerabilities can now be reported privately, as described in the [security policy](https://github.com/faubulous/mentor-vscode/blob/main/SECURITY.md)
- A document with a syntax error keeps its valid statements: while a statement is typed, the rest of a Turtle, TriG, N-Triples or N-Quads document stays in the definitions tree, completion and hovers
- XSD-typed literals are checked against the exact lexical spaces of XML Schema 1.1: `"1.5"^^xsd:integer`, `"12abc"^^xsd:int`, `"1e5"^^xsd:decimal` or `"2023-02-30"^^xsd:date` are now reported, while `"1"^^xsd:boolean`, `"INF"^^xsd:double` and escaped values such as `"\u0031"^^xsd:integer` no longer are; the warning names the expected form
- Fixed triple-single-quoted literals (`'''…'''`) that contain an apostrophe being highlighted as code ([#224](https://github.com/faubulous/mentor-vscode/issues/224))
- Fixed signed numbers such as `-3` in SPARQL `VALUES` blocks and as triple objects being reported as syntax errors ([mentor-rdf-parsers#22](https://github.com/faubulous/mentor-rdf-parsers/issues/22))
- Fixed a stack overflow on large TriG graph blocks, SPARQL triple blocks and N3 formulas ([mentor-rdf-parsers#19](https://github.com/faubulous/mentor-rdf-parsers/issues/19))
- Fixed the red background of invalid text fields in the settings and the SPARQL results toolbar cutting into their rounded corners
- Fixed the OWL reasoner inferring a class to be a sub class of every anonymous union it is a member of: ontologies such as BFO repeat the same union in many restrictions, which gave a class many duplicate inferred super classes
- Formatting no longer changes a document with syntax errors: it is left as it is ([mentor-rdf-serializers#13](https://github.com/faubulous/mentor-rdf-serializers/issues/13))
- Fixed the formatter moving the punctuation after a line comment into the comment, e.g. a `.` or `{` on the line after `# comment` ([mentor-rdf-serializers#15](https://github.com/faubulous/mentor-rdf-serializers/issues/15))
- Updated mentor-rdf to 2.8.1, mentor-rdf-parsers to 2.7.0 and mentor-rdf-serializers to 1.14.1
- Thank you, [@doga](https://github.com/doga), for reporting the literal highlighting bug, [@cbnsndwch](https://github.com/cbnsndwch), for reporting and diagnosing the SPARQL number bug, and [@trackoor](https://github.com/trackoor), for reporting that mentor-rdf-serializers could not be imported in Node.js!

### Version 0.7.1: Referenced Classes and Properties in the Definitions Tree
- Fixed classes and properties from other vocabularies missing from the top level of the definitions tree when the document annotates or declares them, e.g. a `prov:Location` that carries an `rdfs:comment`, or a `prov:Activity` declared as `owl:Class`; their sub classes and sub properties are listed below them again instead of at the top level ([mentor-rdf#38](https://github.com/faubulous/mentor-rdf/issues/38))
- The definitions tree shows the top of a chain of referenced classes or properties that the document states, e.g. `prov:Entity` above `prov:Plan`, and lists a class or property with several super classes below each of them ([mentor-rdf#38](https://github.com/faubulous/mentor-rdf/issues/38))
- The top level of the class and property trees is computed faster for large vocabularies
- Hovers, labels and the missing language tag decoration use the asserted triples only where they ask for them, instead of also picking up inferred ones ([mentor-rdf#36](https://github.com/faubulous/mentor-rdf/pull/36))
- Updated mentor-rdf to 2.6.1 and mentor-rdf-serializers to 1.10.0

### Version 0.7.0: Rename Across Files and Lower Memory Use
- **Breaking change:** renaming an IRI (F2) now also renames it in all other indexed files that reference it; the changes in other files are shown in the Refactor Preview before they are applied. Set `mentor.editor.renameAcrossFiles` to `false` to rename within the document only, as before
- Go to Definition now opens the framework vocabularies shipped with Mentor (RDF, RDFS, OWL, SHACL, SKOS, XSD, …) and the preset SHACL shapes in read-only documents, e.g. for `rdfs:label` or `owl:Class`
- The XSD vocabulary now covers many more XSD 1.1 datatypes and the constraining facets, with labels and descriptions (contributed by [@otellomaria](https://github.com/otellomaria))
- Much lower memory use: indexed files that are not open no longer keep their syntax tree and tokens; a test workspace with 400k triples retains about 0.5 GB instead of 1.8 GB after indexing ([#112](https://github.com/faubulous/mentor-vscode/issues/112), [#124](https://github.com/faubulous/mentor-vscode/issues/124))
- Faster start-up, indexing and editing of large files, and SPARQL results that are no longer re-queried when their view is shown again ([#114](https://github.com/faubulous/mentor-vscode/issues/114), [#116](https://github.com/faubulous/mentor-vscode/issues/116)–[#120](https://github.com/faubulous/mentor-vscode/issues/120), [#127](https://github.com/faubulous/mentor-vscode/issues/127), [#143](https://github.com/faubulous/mentor-vscode/issues/143), [#144](https://github.com/faubulous/mentor-vscode/issues/144), [#150](https://github.com/faubulous/mentor-vscode/issues/150))
- Edits of large documents apply only the triples that changed and skip the inference when no triple changed, and Turtle documents are parsed about 40% faster ([#120](https://github.com/faubulous/mentor-vscode/issues/120))
- Fixed Go to Definition returning a reference in the current document while the workspace is indexed ([#147](https://github.com/faubulous/mentor-vscode/issues/147)), RDF/XML names with upper-case letters not being found ([#130](https://github.com/faubulous/mentor-vscode/issues/130)), commented-out RDF/XML elements being treated as definitions, and properties with an `xsd:unsignedLong` or `xsd:unsignedByte` range not being shown as numeric
- Fixed the definitions tree staying empty for the document that is open when VS Code starts ([#156](https://github.com/faubulous/mentor-vscode/issues/156))
- Fixed Go to Definition, Find References and rename missing prefixed names with colons or escaped characters in the local name, e.g. `ex:a:b` or `ex:a\-b` ([#164](https://github.com/faubulous/mentor-vscode/issues/164)), and renaming a workspace folder rewriting the names of prefix declarations for that folder ([#165](https://github.com/faubulous/mentor-vscode/issues/165))
- Fixed the SPARQL formatter putting a space between a function and its arguments, e.g. `ex:fn (?x)` or `NOW ()` ([mentor-rdf-serializers#5](https://github.com/faubulous/mentor-rdf-serializers/issues/5))
- Updated mentor-rdf to 2.4.0, mentor-rdf-parsers to 2.2.1 and mentor-rdf-serializers to 1.9.3

## Installation

You can install the Mentor extension directly from the [Visual Studio Code marketplace](https://marketplace.visualstudio.com/VSCode). Follow these steps:

1. Open Visual Studio Code.
2. Click on the Extensions view icon on the Sidebar (or press `Ctrl+Shift+X`).
3. In the Extensions view, enter `Mentor` in the search form and press `Enter`.
4. Locate the Mentor extension in the search results and click on the install button.

## Contributing
We appreciate contributions in all forms! By contributing to Mentor, you'll help make it a better tool for the RDF and knowledge graph community. Contributions can take many shapes, including:

- **Bug reports:** If you encounter an issue, please report it to us so we can investigate and fix it. Your feedback helps us understand what works well and what we can improve.

- **Reviews and feedback:** Share your experience with Mentor by leaving a review on the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=faubulous.mentor).

- **Code contributions:** Help us improve the extension by submitting new features, bug fixes, or refactoring existing code.


### Building

To get started, fork this repository on GitHub and then clone the fork to your local computer. Once cloned, add an upstream remote pointing to the primary toolkit repo.

```bash
git clone https://github.com/faubulous/mentor-vscode.git
cd mentor-vscode
```

Install the project dependencies.

```bash
npm install
```

Create a development build of the extension.

```bash
npm run build:watch
```

### Debugging

To start debugging the 'Launch Extension' configuration, follow these steps:

1. Open Visual Studio Code.
2. Click on the Run view icon on the Sidebar (or press `Ctrl+Shift+D`).
3. At the top of the Run view, in the dropdown list of debug configurations, select 'Launch Extension'.
4. After the configuration is set, you can start debugging by clicking on the green 'Start Debugging' button (or press `F5`).

This will start a new instance of Visual Studio Code with the Mentor extension loaded. You can set breakpoints in your code to stop execution and inspect variables, call stack, and so on.

### Packaging 
```bash
npm install --global @vscode/vsce
```

Create a production build and install it into your local Visual Studio Code environment:
```bash
npm run package:install
```

# License
Distributed under the [GPL Version 3 License](LICENSE). See LICENSE for more information.