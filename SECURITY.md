# Security Policy

## Supported Versions

Mentor is released as one extension on the Visual Studio Marketplace and Open VSX. Security fixes go into the latest release only, so please update to it before you report an issue.

| Version         | Supported |
| --------------- | --------- |
| 0.7.x (latest)  | Yes       |
| Older than 0.7  | No        |

## Reporting a Vulnerability

Please **do not** open a public issue, discussion or pull request for a security problem.

Report it privately through GitHub instead:
[Report a vulnerability](https://github.com/faubulous/mentor-vscode/security/advisories/new)
(the *Security* tab of this repository, then *Report a vulnerability*).

A useful report includes:

- the Mentor version, the VS Code version and your operating system,
- what an attacker can do and what they need to do it (for example: the victim opens a file, a workspace or a notebook, or connects to an endpoint),
- steps to reproduce, ideally with a minimal file, workspace or endpoint response,
- any fix or mitigation you have in mind.

## What to Expect

Mentor is maintained by a small team, so the times below are targets rather than guarantees:

- We acknowledge your report within **7 days**.
- We confirm or reject it, and tell you how severe we think it is, within **14 days**.
- We keep you informed while we work on a fix, and agree a disclosure date with you.
- Once a fixed release is out, we publish a GitHub security advisory and credit you, unless you prefer not to be named.

Please give us a reasonable time to release a fix before you disclose the issue publicly.

## Scope

In scope is the code in this repository, the packaged extension and the Mentor libraries it is built on ([mentor-rdf](https://github.com/faubulous/mentor-rdf), [mentor-rdf-parsers](https://github.com/faubulous/mentor-rdf-parsers), [mentor-rdf-serializers](https://github.com/faubulous/mentor-rdf-serializers)). You can report library issues here or in the library's own repository.

We are especially interested in:

- **Untrusted documents and workspaces**: an RDF, SPARQL or SHACL file, a notebook or a workspace that, when opened, runs code, hangs or crashes the extension host, or reads or writes files outside what the user asked for.
- **Workspace Trust bypasses**: an untrusted workspace that gets Mentor to use the SPARQL connection and query settings that are restricted there, or to send network requests to hosts it chooses.
- **Webview injection**: content from documents, query results or endpoint responses that runs script in a Mentor webview or escapes its Content Security Policy.
- **Credential leaks**: endpoint credentials or Microsoft Entra tokens that are kept outside VS Code's secret storage, written to logs or output, or sent to a host other than the one they belong to.

Out of scope:

- vulnerabilities in VS Code itself, in Open VSX or in the Marketplace: report those to their maintainers,
- vulnerabilities in third-party dependencies that Mentor does not expose: report those upstream (we do want to hear about them if Mentor uses the dependency in a way that makes it exploitable),
- `npm audit` findings in development-only dependencies that are not part of the packaged extension,
- the behaviour of SPARQL endpoints you connect to, and queries or updates you run against them on purpose.

## How Mentor Handles Security-Relevant Data

Some background that may help you assess a finding:

- In untrusted workspaces Mentor ignores the SPARQL connection and query template settings listed under `capabilities.untrustedWorkspaces` in [package.json](package.json).
- Endpoint credentials are stored in VS Code's secret storage, one entry per connection.
- Webviews load scripts, styles and fonts only from the extension (`default-src 'none'`).
- Mentor contacts the network only when the user asks it to: when they run a SPARQL query (it reaches the endpoint it targets and any host named in a `SERVICE` clause) or test a connection, sign in with Microsoft Entra, or run the command that downloads prefixes from prefix.cc.
