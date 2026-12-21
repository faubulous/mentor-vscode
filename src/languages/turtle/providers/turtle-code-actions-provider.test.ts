import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import { SH } from '@faubulous/mentor-rdf';
import { RdfToken } from '@faubulous/mentor-rdf-parsers';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

const { mockGetDocumentContext, mockGetPrefixesWithErrorCode } = vi.hoisted(() => ({
    mockGetDocumentContext: vi.fn(),
    mockGetPrefixesWithErrorCode: vi.fn((_document: unknown, _diagnostics: unknown, _code: string) => [] as string[]),
}));

vi.mock('tsyringe', () => ({
    container: {
        resolve: vi.fn((token: string) => {
            if (token === ServiceToken.DocumentContextService) return { getDocumentContext: mockGetDocumentContext };
            return {};
        }),
    },
    injectable: () => (_target: any) => _target,
    inject: () => () => {},
    singleton: () => (_target: any) => _target,
}));

vi.mock('@src/utilities/vscode/diagnostic', () => ({
    getPrefixesWithErrorCode: (...args: Parameters<typeof mockGetPrefixesWithErrorCode>) => mockGetPrefixesWithErrorCode(...args),
}));

import { TurtleCodeActionsProvider } from '@src/languages/turtle/providers/turtle-code-actions-provider';
import { ServiceToken } from '@src/services/tokens';

// A mock document with lineAt/lineCount support
const mockDoc = {
    uri: vscode.Uri.parse('file:///test.ttl'),
    getText: () => '',
    lineCount: 20,
    lineAt: (line: number) => ({
        range: new vscode.Range(new vscode.Position(line, 0), new vscode.Position(line, 80)),
        rangeIncludingLineBreak: new vscode.Range(new vscode.Position(line, 0), new vscode.Position(line + 1, 0)),
    }),
} as any;

const emptyRange = new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 0));

// Token factory helpers
function makeToken(name: string, image: string, line = 1, col = 1): any {
    return {
        tokenType: { name },
        image,
        startLine: line,
        startColumn: col,
        endLine: line,
        endColumn: col + image.length - 1,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    mockGetDocumentContext.mockReturnValue(null);
    mockGetPrefixesWithErrorCode.mockReturnValue([]);
});

describe('TurtleCodeActionsProvider', () => {
    describe('providedCodeActionKinds', () => {
        it('is a non-empty array', () => {
            expect(TurtleCodeActionsProvider.providedCodeActionKinds.length).toBeGreaterThan(0);
        });

        it('contains a QuickFix kind', () => {
            expect(TurtleCodeActionsProvider.providedCodeActionKinds).toContainEqual(vscode.CodeActionKind.QuickFix);
        });

        it('contains a Refactor kind', () => {
            expect(TurtleCodeActionsProvider.providedCodeActionKinds).toContainEqual(vscode.CodeActionKind.Refactor);
        });

        it('contains the source action that adds generated values', () => {
            expect(TurtleCodeActionsProvider.providedCodeActionKinds).toContainEqual(TurtleCodeActionsProvider.addGeneratedValuesKind);
            expect(TurtleCodeActionsProvider.addGeneratedValuesKind.value).toBe('source.addGeneratedValues');
        });

        it('contains the source action that fixes all IRI and value results, which runs on save', () => {
            expect(TurtleCodeActionsProvider.providedCodeActionKinds).toContainEqual(TurtleCodeActionsProvider.fixAllKind);
            expect(TurtleCodeActionsProvider.fixAllKind.value).toBe('source.fixAll.mentor');
        });

        it('contains exactly four kinds', () => {
            expect(TurtleCodeActionsProvider.providedCodeActionKinds).toHaveLength(4);
        });
    });

    describe('constructor', () => {
        it('can be instantiated without throwing', () => {
            expect(() => new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any)).not.toThrow();
        });
    });

    describe('provideCodeActions', () => {
        it('returns empty array when no document context', async () => {
            mockGetDocumentContext.mockReturnValue(null);
            const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
            const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [], triggerKind: 1 } as any);
            expect(Array.isArray(result)).toBe(true);
        });

        it('returns array when context exists but no tokens', async () => {
            mockGetDocumentContext.mockReturnValue({
                namespaces: {},
                tokens: [],
                getTokenAtPosition: vi.fn(() => null),
                getTokenIndexAtPosition: vi.fn(() => -1),
            });
            const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
            const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [], triggerKind: 1 } as any);
            expect(Array.isArray(result)).toBe(true);
        });

        it('calls _provideFixMissingPrefixesActions with diagnostics', async () => {
            mockGetDocumentContext.mockReturnValue(null);
            mockGetPrefixesWithErrorCode.mockReturnValue([]);
            const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
            const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [{ code: 'missingPrefix', message: '' }], triggerKind: 1 } as any);
            expect(Array.isArray(result)).toBe(true);
        });

        describe('IRIREF token → Define prefix for IRI action', () => {
            it('returns a code action to define prefix for IRI when cursor is on IRIREF', async () => {
                const irirefToken = makeToken(RdfToken.IRIREF.name, '<http://example.org/foo#Bar>');
                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens: [irirefToken],
                    getTokenAtPosition: vi.fn(() => irirefToken),
                    getTokenIndexAtPosition: vi.fn(() => 0),
                });

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [], triggerKind: 1 } as any);

                const action = result.find(a => a.command?.command === 'mentor.command.implementPrefixForIri');
                expect(action).toBeDefined();
                expect(action!.title).toBe('Define prefix for IRI');
                expect(action!.kind).toEqual(vscode.CodeActionKind.Refactor);
            });
        });

        describe('PNAME_NS token → Sort prefixes action', () => {
            it('returns sort prefixes action when cursor is on PNAME_NS', async () => {
                const pnameToken = makeToken(RdfToken.PNAME_NS.name, 'ex:');
                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens: [pnameToken],
                    getTokenAtPosition: vi.fn(() => pnameToken),
                    getTokenIndexAtPosition: vi.fn(() => 0),
                });

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [], triggerKind: 1 } as any);

                const sortAction = result.find(a => a.command?.command === 'mentor.command.sortPrefixes');
                expect(sortAction).toBeDefined();
                expect(sortAction!.title).toBe('Sort prefixes');
            });

            it('does NOT return a convert action for PNAME_NS (only PREFIX/TTL_PREFIX get convert actions)', async () => {
                const pnameToken = makeToken(RdfToken.PNAME_NS.name, 'ex:');
                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens: [pnameToken],
                    getTokenAtPosition: vi.fn(() => pnameToken),
                    getTokenIndexAtPosition: vi.fn(() => 0),
                });

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [], triggerKind: 1 } as any);

                const convertAction = result.find(a => a.title?.startsWith('Convert all'));
                expect(convertAction).toBeUndefined();
            });
        });

        describe('prefix → Make default prefix action', () => {
            const prefixToken = makeToken(RdfToken.PREFIX.name, 'PREFIX', 1, 1);
            const pnameNsToken = makeToken(RdfToken.PNAME_NS.name, 'ex:', 1, 8);
            const irirefToken = makeToken(RdfToken.IRIREF.name, '<http://example.org/>', 1, 12);
            const pnameLnToken = makeToken(RdfToken.PNAME_LN.name, 'ex:Thing', 2, 1);

            /**
             * Gets the make-default-prefix actions offered with the cursor on a token.
             * @param token The token at the cursor.
             * @param position The position of the cursor.
             * @param namespaces The declared prefixes of the document.
             */
            async function getDefaultPrefixActions(token: any, position: vscode.Position, namespaces: Record<string, string> = { ex: 'http://example.org/' }) {
                mockGetDocumentContext.mockReturnValue({ tokens: [prefixToken, pnameNsToken, irirefToken, pnameLnToken], namespaces });

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const range = new vscode.Range(position, position);
                const result = await provider.provideCodeActions(mockDoc, range, { diagnostics: [], triggerKind: 1 } as any);

                return result.filter(action => action.command?.command === 'mentor.command.makeDefaultPrefix');
            }

            it('is offered on the keyword of a prefix declaration, for the prefix it declares', async () => {
                const [action] = await getDefaultPrefixActions(prefixToken, new vscode.Position(0, 2));

                expect(action.title).toBe('Make ex: the default prefix (:)');
                expect(action.kind).toEqual(vscode.CodeActionKind.RefactorRewrite);
                expect(action.command!.arguments).toEqual([mockDoc.uri, new vscode.Position(0, 7)]);
            });

            it('is offered on the prefix of a prefixed name', async () => {
                const actions = await getDefaultPrefixActions(pnameLnToken, new vscode.Position(1, 1));

                expect(actions).toHaveLength(1);
                expect(actions[0].command!.arguments).toEqual([mockDoc.uri, new vscode.Position(1, 0)]);
            });

            it('is not offered on the local part of a prefixed name', async () => {
                expect(await getDefaultPrefixActions(pnameLnToken, new vscode.Position(1, 5))).toHaveLength(0);
            });

            it('is not offered when the empty prefix is declared', async () => {
                expect(await getDefaultPrefixActions(pnameNsToken, new vscode.Position(0, 8), { ex: 'http://example.org/', '': 'http://example.org/other#' })).toHaveLength(0);
            });
        });

        describe('PREFIX token → Convert all to @prefix', () => {
            it('returns sort and convert-to-@prefix actions for PREFIX token', async () => {
                const prefixToken = makeToken(RdfToken.PREFIX.name, 'PREFIX', 1, 1);
                const pnameNsToken = makeToken(RdfToken.PNAME_NS.name, 'ex:', 1, 8);
                const irirefToken = makeToken(RdfToken.IRIREF.name, '<http://example.org/>', 1, 12);
                const tokens = [prefixToken, pnameNsToken, irirefToken];

                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens,
                    getTokenAtPosition: vi.fn(() => prefixToken),
                    getTokenIndexAtPosition: vi.fn(() => 0),
                });

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [], triggerKind: 1 } as any);

                const sortAction = result.find(a => a.command?.command === 'mentor.command.sortPrefixes');
                expect(sortAction).toBeDefined();

                const convertAction = result.find(a => a.title === 'Convert all to @prefix');
                expect(convertAction).toBeDefined();
                expect(convertAction!.kind).toEqual(vscode.CodeActionKind.Refactor);
            });
        });

        describe('TTL_PREFIX token → Convert all to PREFIX', () => {
            it('returns sort and convert-to-PREFIX actions for TTL_PREFIX token', async () => {
                const ttlPrefixToken = makeToken(RdfToken.TTL_PREFIX.name, '@prefix', 1, 1);
                const pnameNsToken = makeToken(RdfToken.PNAME_NS.name, 'rdfs:', 1, 9);
                const irirefToken = makeToken(RdfToken.IRIREF.name, '<http://www.w3.org/2000/01/rdf-schema#>', 1, 15);
                const tokens = [ttlPrefixToken, pnameNsToken, irirefToken];

                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens,
                    getTokenAtPosition: vi.fn(() => ttlPrefixToken),
                    getTokenIndexAtPosition: vi.fn(() => 0),
                });

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [], triggerKind: 1 } as any);

                const sortAction = result.find(a => a.command?.command === 'mentor.command.sortPrefixes');
                expect(sortAction).toBeDefined();

                const convertAction = result.find(a => a.title === 'Convert all to PREFIX');
                expect(convertAction).toBeDefined();
            });
        });

        describe('_createInlineSelectedPrefixesAction', () => {
            it('returns inline action when selection contains a prefix declaration with usages', async () => {
                // @prefix ex: <http://example.org/> .   (line 0)
                // ex:Foo rdfs:type ex:Bar .             (line 1)
                const ttlPrefix = makeToken(RdfToken.TTL_PREFIX.name, '@prefix', 1, 1);
                const pnameDecl = makeToken(RdfToken.PNAME_NS.name, 'ex:', 1, 9);
                const irirefDecl = makeToken(RdfToken.IRIREF.name, '<http://example.org/>', 1, 13);
                const pnameLn = { ...makeToken(RdfToken.PNAME_LN.name, 'ex:Foo', 2, 1), startLine: 2, endLine: 2 };
                const period = makeToken(RdfToken.PERIOD.name, '.', 1, 35);
                const tokens = [ttlPrefix, pnameDecl, irirefDecl, period, pnameLn];

                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens,
                    getTokenAtPosition: vi.fn(() => null),
                    getTokenIndexAtPosition: vi.fn(() => -1),
                });

                // Selection spans line 0 (where @prefix is)
                const selection = new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 40));

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, selection, { diagnostics: [], triggerKind: 1 } as any);

                const inlineAction = result.find(a => a.title?.startsWith('Inline prefix'));
                expect(inlineAction).toBeDefined();
            });

            it('does not return inline action when selection has no prefix declarations', async () => {
                const pnameLn = makeToken(RdfToken.PNAME_LN.name, 'ex:Foo', 2, 1);
                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens: [pnameLn],
                    getTokenAtPosition: vi.fn(() => null),
                    getTokenIndexAtPosition: vi.fn(() => -1),
                });

                const selection = new vscode.Range(new vscode.Position(1, 0), new vscode.Position(1, 10));

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, selection, { diagnostics: [], triggerKind: 1 } as any);

                const inlineAction = result.find(a => a.title?.startsWith('Inline prefix'));
                expect(inlineAction).toBeUndefined();
            });

            it('returns undefined when prefix declaration token has no namespace definition', async () => {
                // A PREFIX token that getNamespaceDefinition cannot resolve (no IRIREF after it)
                const prefixToken = makeToken(RdfToken.TTL_PREFIX.name, '@prefix', 1, 1);
                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens: [prefixToken],
                    getTokenAtPosition: vi.fn(() => null),
                });

                const selection = new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 50));
                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, selection, { diagnostics: [], triggerKind: 1 } as any);
                const inlineAction = result.find(a => a.title?.startsWith('Inline'));
                expect(inlineAction).toBeUndefined();
            });

            it('handles PNAME token on same line as prefix declaration (skip usage)', async () => {
                // @prefix ex: <http://example.org/> .  on line 0
                // ex: (PNAME_NS also on line 0, same as prefix decl → should be skipped as replacement)
                const ttlPrefix = makeToken(RdfToken.TTL_PREFIX.name, '@prefix', 1, 1);
                const pnameDecl = makeToken(RdfToken.PNAME_NS.name, 'ex:', 1, 9);
                const irirefDecl = makeToken(RdfToken.IRIREF.name, '<http://example.org/>', 1, 13);
                const period = makeToken(RdfToken.PERIOD.name, '.', 1, 35);
                const tokens = [ttlPrefix, pnameDecl, irirefDecl, period];

                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens,
                    getTokenAtPosition: vi.fn(() => null),
                });

                const selection = new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 40));
                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, selection, { diagnostics: [], triggerKind: 1 } as any);
                // PNAME on same declaration line is skipped (no replacement), but prefix line is deleted
                // → edit.size > 0 (delete edit present), action IS returned
                const inlineAction = result.find(a => a.title?.startsWith('Inline'));
                expect(inlineAction).toBeDefined();
            });

            it('handles PNAME token with unknown prefix (not in prefixToIri map)', async () => {
                // @prefix ex: <http://example.org/> .   (line 0)
                // other:Foo on line 1 — prefix 'other' not in selected declarations
                const ttlPrefix = makeToken(RdfToken.TTL_PREFIX.name, '@prefix', 1, 1);
                const pnameDecl = makeToken(RdfToken.PNAME_NS.name, 'ex:', 1, 9);
                const irirefDecl = makeToken(RdfToken.IRIREF.name, '<http://example.org/>', 1, 13);
                const period = makeToken(RdfToken.PERIOD.name, '.', 1, 35);
                const otherPname = { ...makeToken(RdfToken.PNAME_LN.name, 'other:Foo', 2, 1), startLine: 2, endLine: 2 };
                const tokens = [ttlPrefix, pnameDecl, irirefDecl, period, otherPname];

                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens,
                    getTokenAtPosition: vi.fn(() => null),
                });

                const selection = new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 40));
                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, selection, { diagnostics: [], triggerKind: 1 } as any);
                // 'other' prefix is not in prefixToIri map → skipped (no replacement added)
                // declaration delete is still added → edit.size > 0, action IS returned
                const inlineAction = result.find(a => a.title?.startsWith('Inline'));
                expect(inlineAction).toBeDefined();
            });

            it('skips prefix declaration line when it is out of document bounds', async () => {
                // Cover line 164: `if (line < 0 || line >= document.lineCount) continue`
                // Token on line 25 (0-indexed = 24) which is >= mockDoc.lineCount (20)
                const ttlPrefix = makeToken(RdfToken.TTL_PREFIX.name, '@prefix', 25, 1);
                const pnameDecl = makeToken(RdfToken.PNAME_NS.name, 'ex:', 25, 9);
                const irirefDecl = makeToken(RdfToken.IRIREF.name, '<http://example.org/>', 25, 13);
                const period = makeToken(RdfToken.PERIOD.name, '.', 25, 35);
                const tokens = [ttlPrefix, pnameDecl, irirefDecl, period];

                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens,
                    getTokenAtPosition: vi.fn(() => null),
                });

                const selection = new vscode.Range(new vscode.Position(24, 0), new vscode.Position(24, 40));
                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, selection, { diagnostics: [], triggerKind: 1 } as any);
                // No edit was added (declaration line is out of bounds, no PNAME replacements)
                // → edit.size === 0 → action not returned
                const inlineAction = result.find(a => a.title?.startsWith('Inline'));
                expect(inlineAction).toBeUndefined();
            });

            it('skips PNAME token when expanded IRI is undefined', async () => {
                // Cover line 187: `if (!expandedIri) continue`
                // Create a PNAME_LN token whose image has no colon → getIriFromPrefixedName returns undefined
                const ttlPrefix = makeToken(RdfToken.TTL_PREFIX.name, '@prefix', 1, 1);
                const pnameDecl = makeToken(RdfToken.PNAME_NS.name, 'ex:', 1, 9);
                const irirefDecl = makeToken(RdfToken.IRIREF.name, '<http://example.org/>', 1, 13);
                const period = makeToken(RdfToken.PERIOD.name, '.', 1, 35);
                // PNAME_LN token with no colon in image → getIriFromPrefixedName returns undefined
                const noColonToken = { ...makeToken(RdfToken.PNAME_LN.name, 'ex', 2, 1), startLine: 2, endLine: 2 };
                const tokens = [ttlPrefix, pnameDecl, irirefDecl, period, noColonToken];

                mockGetDocumentContext.mockReturnValue({
                    namespaces: {},
                    tokens,
                    getTokenAtPosition: vi.fn(() => null),
                });

                const selection = new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 40));
                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, selection, { diagnostics: [], triggerKind: 1 } as any);
                // Declaration line is deleted (edit.size > 0), action IS returned (just no replacement for 'ex')
                const inlineAction = result.find(a => a.title?.startsWith('Inline'));
                expect(inlineAction).toBeDefined();
            });
        });

        describe('_provideFixMissingPrefixesActions', () => {
            it('returns "Implement missing prefixes" when document has undefined prefixes', async () => {
                mockGetDocumentContext.mockReturnValue(null);
                mockGetPrefixesWithErrorCode.mockImplementation((_doc, _diag, code) =>
                    code === 'UndefinedNamespacePrefixError' ? ['owl'] : []
                );

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [], triggerKind: 1 } as any);

                const action = result.find(a => a.title === 'Implement missing prefixes');
                expect(action).toBeDefined();
                expect(action!.command?.command).toBe('mentor.command.implementPrefixes');
                expect(action!.kind).toEqual(vscode.CodeActionKind.QuickFix);
            });

            it('returns "Remove unused prefixes" when document has unused prefixes', async () => {
                mockGetDocumentContext.mockReturnValue(null);
                mockGetPrefixesWithErrorCode.mockImplementation((_doc, _diag, code) =>
                    code === 'UnusedNamespacePrefixHint' ? ['rdfs'] : []
                );

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: [], triggerKind: 1 } as any);

                const action = result.find(a => a.title === 'Remove unused prefixes');
                expect(action).toBeDefined();
                expect(action!.command?.command).toBe('mentor.command.deletePrefixes');
            });

            it('returns per-diagnostic "Implement missing prefix: X" action', async () => {
                mockGetDocumentContext.mockReturnValue(null);
                // Document-level calls return empty, per-diagnostic call returns ['foaf']
                mockGetPrefixesWithErrorCode.mockImplementation((_doc, diagnostics, code) => {
                    if (code === 'UndefinedNamespacePrefixError' && Array.isArray(diagnostics) && diagnostics.length > 0) return ['foaf'];
                    return [];
                });

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const diag = [{ code: 'UndefinedNamespacePrefixError', message: 'foaf: not defined' }];
                const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: diag, triggerKind: 1 } as any);

                const action = result.find(a => a.title === 'Implement missing prefix: foaf');
                expect(action).toBeDefined();
                expect(action!.command?.command).toBe('mentor.command.implementPrefixes');
            });

            it('returns per-diagnostic "Remove unused prefix: X" action', async () => {
                mockGetDocumentContext.mockReturnValue(null);
                mockGetPrefixesWithErrorCode.mockImplementation((_doc, diagnostics, code) => {
                    if (code === 'UnusedNamespacePrefixHint' && Array.isArray(diagnostics) && diagnostics.length > 0) return ['skos'];
                    return [];
                });

                const provider = new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext } as any);
                const diag = [{ code: 'UnusedNamespacePrefixHint', message: 'skos: unused' }];
                const result = await provider.provideCodeActions(mockDoc, emptyRange, { diagnostics: diag, triggerKind: 1 } as any);

                const action = result.find(a => a.title === 'Remove unused prefix: skos');
                expect(action).toBeDefined();
                expect(action!.command?.command).toBe('mentor.command.deletePrefixes');
            });
        });

        describe('_provideConformingIriActions', () => {
            const PUMP = 'https://example.org/plant#Pump';
            const subjectRange = new vscode.Range(new vscode.Position(4, 0), new vscode.Position(4, 5));

            /**
             * Builds a provider whose document context places the subject at `subjectRange` and whose
             * last IRI validation gave a nonconforming result with the given expected IRI, from the
             * given shape.
             */
            function createProvider(expected: string, options: { resultShape?: object; severity?: string; graphIri?: string } = {}) {
                const context = {
                    graphIri: vscode.Uri.parse(options.graphIri ?? 'workspace:///ontologies/plant.ttl'),
                    namespaces: { '': 'https://example.org/plant#', shapes: 'https://example.org/shapes#' },
                    subjects: { first: (iri: string) => iri === PUMP ? subjectRange : undefined },
                };

                const contextService = {
                    getDocumentContext: mockGetDocumentContext,
                    getDocumentContextFromUri: () => context,
                };

                const results = {
                    getValidationResults: () => [{ code: 'NonconformingIri', focusNode: { value: PUMP }, severity: options.severity ?? SH.Warning, message: '', expected }],
                    getResultShape: () => options.resultShape,
                    getResultRange: () => subjectRange,
                    isFixable: () => true,
                };

                return new TurtleCodeActionsProvider(contextService as any, results as any);
            }

            const diagnostic = { code: 'NonconformingIri', range: subjectRange, message: '' };

            it('offers a rename to the expected IRI in the same namespace', async () => {
                const provider = createProvider('https://example.org/plant#WaterPump');

                const result = await provider.provideCodeActions(mockDoc, subjectRange, { diagnostics: [diagnostic], triggerKind: 1 } as any);
                const action = result.find(a => a.title === 'Rename to :WaterPump');

                expect(action).toBeDefined();
                expect(action!.kind).toEqual(vscode.CodeActionKind.QuickFix);
                expect(action!.command?.command).toBe('mentor.command.renameToConformingIri');
                expect(action!.command?.arguments?.slice(2)).toEqual([PUMP, 'https://example.org/plant#WaterPump']);
            });

            it('offers to deprecate the IRI and replace it by the expected one, not as the preferred fix', async () => {
                const provider = createProvider('https://example.org/plant#WaterPump');

                const result = await provider.provideCodeActions(mockDoc, subjectRange, { diagnostics: [diagnostic], triggerKind: 1 } as any);
                const action = result.find(a => a.title === 'Deprecate and replace with :WaterPump');

                expect(action).toBeDefined();
                expect(action!.isPreferred).toBe(false);
                expect(action!.kind).toEqual(vscode.CodeActionKind.RefactorRewrite);
                expect(action!.command?.command).toBe('mentor.command.deprecateAndReplaceIri');
                expect(action!.command?.arguments?.slice(2)).toEqual([PUMP, 'https://example.org/plant#WaterPump']);
            });

            it('offers no rename to an IRI in another namespace', async () => {
                const provider = createProvider('https://example.org/schemes/plant/WaterPump');

                const result = await provider.provideCodeActions(mockDoc, subjectRange, { diagnostics: [diagnostic], triggerKind: 1 } as any);

                expect(result.some(a => a.title.startsWith('Rename to') || a.title.startsWith('Deprecate'))).toBe(false);
            });

            it('offers no rename without a nonconforming diagnostic at the range', async () => {
                const provider = createProvider('https://example.org/plant#WaterPump');

                const result = await provider.provideCodeActions(mockDoc, subjectRange, { diagnostics: [], triggerKind: 1 } as any);

                expect(result.some(a => a.title.startsWith('Rename to'))).toBe(false);
            });

            const RESULT_SHAPE = { shape: 'https://example.org/shapes#ClassShape', shapesGraph: 'workspace:///shapes/core.ttl' };

            /**
             * Gives the titles of the quick fixes that write `.mentor/config.json`, with the command
             * arguments of each; the choices of "Configure validation…" as their titles and arguments.
             */
            async function getConfigurationActions(provider: TurtleCodeActionsProvider) {
                const result = await provider.provideCodeActions(mockDoc, subjectRange, { diagnostics: [diagnostic], triggerKind: 1 } as any);

                return result.flatMap(a => {
                    switch (a.command?.command) {
                        case 'mentor.command.addValidationConfigurationEntry':
                            return [[a.title, a.command.arguments]];
                        case 'mentor.command.configureShapeValidation': {
                            const [shapeLabel, choices] = a.command.arguments as [string, vscode.Command[]];

                            return [[a.title, [shapeLabel, choices.map(choice => [choice.title, choice.command, choice.arguments])]]];
                        }
                        default:
                            return [];
                    }
                });
            }

            it('offers to suppress the result, and to configure the validation of its shape: lower its severity, exclude it or its shapes graph', async () => {
                const provider = createProvider('https://example.org/plant#WaterPump', { resultShape: RESULT_SHAPE });
                const addEntry = 'mentor.command.addValidationConfigurationEntry';

                expect(await getConfigurationActions(provider)).toEqual([
                    ['Suppress this result', ['suppressions', { focusNode: PUMP, shape: RESULT_SHAPE.shape, constraint: 'NonconformingIri' }]],
                    ['Configure validation of shapes:ClassShape…', ['shapes:ClassShape', [
                        ['Lower the severity of shapes:ClassShape…', 'mentor.command.lowerShapeSeverity', [RESULT_SHAPE.shape, 'shapes:ClassShape', SH.Warning]],
                        ['Exclude shapes:ClassShape from this file', addEntry, ['exclusions', { shape: RESULT_SHAPE.shape, files: ['ontologies/plant.ttl'] }]],
                        ['Exclude shapes:ClassShape from this folder', addEntry, ['exclusions', { shape: RESULT_SHAPE.shape, files: ['ontologies/**'] }]],
                        ['Exclude shapes/core.ttl from this file', addEntry, ['exclusions', { shapes: ['shapes/core.ttl'], files: ['ontologies/plant.ttl'] }]],
                        ['Exclude shapes/core.ttl from this folder', addEntry, ['exclusions', { shapes: ['shapes/core.ttl'], files: ['ontologies/**'] }]],
                        ['Exclude shapes/core.ttl from the workspace', addEntry, ['exclusions', { shapes: ['shapes/core.ttl'], files: ['**'] }]],
                    ]]],
                ]);
            });

            it('offers no folder for a file at the workspace root and no lower severity below Info', async () => {
                const provider = createProvider('https://example.org/plant#WaterPump', { resultShape: RESULT_SHAPE, severity: SH.Info, graphIri: 'workspace:///plant.ttl' });
                const [, configure] = await getConfigurationActions(provider);
                const choices = (configure[1] as [string, [string][]])[1].map(([title]) => title);

                expect(choices).toEqual([
                    'Exclude shapes:ClassShape from this file',
                    'Exclude shapes/core.ttl from this file',
                    'Exclude shapes/core.ttl from the workspace',
                ]);
            });

            it('offers no configuration fixes for a result without a named shape', async () => {
                const provider = createProvider('https://example.org/plant#WaterPump');

                expect(await getConfigurationActions(provider)).toEqual([]);
            });
        });
    });
});


describe('TurtleCodeActionsProvider generated values', () => {
    const PUMP = 'https://example.org/plant#Pump';
    const SKOS_NOTATION = 'http://www.w3.org/2004/02/skos/core#notation';
    const subjectRange = new vscode.Range(new vscode.Position(4, 0), new vscode.Position(4, 5));
    const generated = { termType: 'Literal', value: 'Q-0042', language: '', datatype: { termType: 'NamedNode', value: 'http://www.w3.org/2001/XMLSchema#string' } };

    /**
     * Builds a provider whose last IRI validation gave a value result with the given code for
     * `skos:notation` of the subject at `subjectRange`, and whose value shapes generate `"Q-0042"`.
     */
    function createProvider(code: string, options: { value?: object; hasValueShapes?: boolean } = {}) {
        const context = {
            graphIri: vscode.Uri.parse('workspace:///ontologies/plant.ttl'),
            namespaces: { '': 'https://example.org/plant#', skos: 'http://www.w3.org/2004/02/skos/core#' },
            subjects: { first: (iri: string) => iri === PUMP ? subjectRange : undefined },
        };

        const contextService = {
            getDocumentContext: mockGetDocumentContext,
            getDocumentContextFromUri: () => context,
        };

        const results = {
            getValidationResults: () => [{ code, focusNode: { value: PUMP }, severity: SH.Warning, message: '', valueShape: { path: SKOS_NOTATION } }],
            getResultShape: () => undefined,
            getResultRange: () => subjectRange,
            isFixable: () => true,
            hasValueShapes: vi.fn(() => options.hasValueShapes ?? true),
            generateValue: vi.fn(() => 'value' in options ? options.value : generated),
        };

        return new TurtleCodeActionsProvider(contextService as any, results as any);
    }

    /**
     * Gives the code actions for a diagnostic with a code at the subject.
     */
    async function getActions(provider: TurtleCodeActionsProvider, code: string, only?: vscode.CodeActionKind) {
        return provider.provideCodeActions(mockDoc, subjectRange, { diagnostics: [{ code, range: subjectRange, message: '' }], triggerKind: 1, only } as any);
    }

    it('offers to add the generated value of a property without a value', async () => {
        const actions = await getActions(createProvider('PendingValue'), 'PendingValue');
        const action = actions.find(a => a.title === 'Add skos:notation "Q-0042"');

        expect(action).toBeDefined();
        expect(action!.isPreferred).toBe(true);
        expect(action!.command?.command).toBe('mentor.command.writeGeneratedValue');
        expect(action!.command?.arguments?.slice(1)).toEqual([PUMP, { predicate: SKOS_NOTATION, value: generated }]);
    });

    it('offers to set a property that does not conform to the generated value', async () => {
        const actions = await getActions(createProvider('NonconformingValue'), 'NonconformingValue');

        expect(actions.map(a => a.title)).toContain('Set skos:notation to "Q-0042"');
    });

    it('offers no value when its template cannot make one yet', async () => {
        const actions = await getActions(createProvider('PendingValue', { value: undefined }), 'PendingValue');

        expect(actions.some(a => a.command?.command === 'mentor.command.writeGeneratedValue')).toBe(false);
    });

    it('offers no value for other results', async () => {
        const actions = await getActions(createProvider('ValueCollision'), 'ValueCollision');

        expect(actions.some(a => a.command?.command === 'mentor.command.writeGeneratedValue')).toBe(false);
    });

    it('offers the source action that adds the generated values of the document when source actions are asked for', async () => {
        const actions = await getActions(createProvider('PendingValue'), 'PendingValue', vscode.CodeActionKind.Source);
        const action = actions.find(a => a.title === 'Add generated values in this file');

        expect(action).toBeDefined();
        expect(action!.kind).toEqual(TurtleCodeActionsProvider.addGeneratedValuesKind);
        expect(action!.command?.command).toBe('mentor.command.addGeneratedValues');
        expect(action!.command?.arguments).toEqual([mockDoc.uri]);
    });

    it('offers no source action when quick fixes are asked for or no value shapes apply', async () => {
        const quickFixes = await getActions(createProvider('PendingValue'), 'PendingValue', vscode.CodeActionKind.QuickFix);
        const withoutShapes = await getActions(createProvider('PendingValue', { hasValueShapes: false }), 'PendingValue', vscode.CodeActionKind.Source);
        const isSourceAction = (action: vscode.CodeAction) => action.title === 'Add generated values in this file';

        expect(quickFixes.some(isSourceAction)).toBe(false);
        expect(withoutShapes.some(isSourceAction)).toBe(false);
    });
});

describe('TurtleCodeActionsProvider fix all', () => {
    const PUMP = 'https://example.org/plant#Pump';
    const VALVE = 'https://example.org/plant#Valve';
    const SKOS_NOTATION = 'http://www.w3.org/2004/02/skos/core#notation';
    const RDFS_COMMENT = 'http://www.w3.org/2000/01/rdf-schema#comment';
    const pumpRange = new vscode.Range(new vscode.Position(4, 0), new vscode.Position(4, 5));
    const valveRange = new vscode.Range(new vscode.Position(8, 0), new vscode.Position(8, 6));

    /**
     * A value result about a resource; `ValueCollision` is not fixable.
     */
    function valueResult(code: string, focusNode: string, path: string) {
        return { code, focusNode: { value: focusNode }, severity: SH.Warning, message: '', valueShape: { path } };
    }

    /**
     * Builds a provider whose last IRI validation gave the given results; results about the pump
     * are shown at `pumpRange`, those about the valve at `valveRange`.
     */
    function createProvider(results: object[]) {
        const context = {
            graphIri: vscode.Uri.parse('workspace:///ontologies/plant.ttl'),
            namespaces: { '': 'https://example.org/plant#' },
            subjects: { first: () => undefined },
        };

        const iriResults = {
            getValidationResults: () => results,
            getResultShape: () => undefined,
            getResultRange: (_context: unknown, result: { focusNode: { value: string } }) => result.focusNode.value === PUMP ? pumpRange : valveRange,
            hasValueShapes: () => true,
            generateValue: () => undefined,
            isFixable: (result: { code: string }) => result.code !== 'ValueCollision',
        };

        return new TurtleCodeActionsProvider({ getDocumentContext: mockGetDocumentContext, getDocumentContextFromUri: () => context } as any, iriResults as any);
    }

    /**
     * Gives the titles and command arguments of the fix-all actions for the diagnostics of the
     * pump's results.
     */
    async function getFixAllActions(provider: TurtleCodeActionsProvider, codes: string[]) {
        const diagnostics = codes.map(code => ({ code, range: pumpRange, message: '' }));
        const actions = await provider.provideCodeActions(mockDoc, pumpRange, { diagnostics, triggerKind: 1 } as any);

        return actions.filter(action => action.command?.command === 'mentor.command.fixAllIriIssues').map(action => [action.title, action.command?.arguments?.slice(1)]);
    }

    it('offers to fix all issues of a resource with several fixable results', async () => {
        const provider = createProvider([valueResult('PendingValue', PUMP, SKOS_NOTATION), valueResult('NonconformingValue', PUMP, RDFS_COMMENT)]);

        expect(await getFixAllActions(provider, ['PendingValue', 'NonconformingValue'])).toEqual([
            ['Fix all IRI and value issues of :Pump', [PUMP]]
        ]);
    });

    it('offers to fix all issues of the resource only, when it has several and the file has more', async () => {
        const provider = createProvider([valueResult('PendingValue', PUMP, SKOS_NOTATION), valueResult('NonconformingValue', PUMP, RDFS_COMMENT), valueResult('PendingValue', VALVE, SKOS_NOTATION)]);

        expect(await getFixAllActions(provider, ['PendingValue', 'NonconformingValue'])).toEqual([
            ['Fix all IRI and value issues of :Pump', [PUMP]]
        ]);
    });

    it('offers to fix all issues of the file when it has more fixable results than the resource', async () => {
        const provider = createProvider([valueResult('PendingValue', PUMP, SKOS_NOTATION), valueResult('PendingValue', VALVE, SKOS_NOTATION)]);

        expect(await getFixAllActions(provider, ['PendingValue'])).toEqual([
            ['Fix all IRI and value issues in this file', []]
        ]);
    });

    it('offers no fix-all for a single fixable result, and counts no collisions', async () => {
        const provider = createProvider([valueResult('PendingValue', PUMP, SKOS_NOTATION), valueResult('ValueCollision', PUMP, RDFS_COMMENT), valueResult('ValueCollision', VALVE, RDFS_COMMENT)]);

        expect(await getFixAllActions(provider, ['PendingValue', 'ValueCollision'])).toEqual([]);
    });

    it('offers the source action that fixes all issues of the file when fix-all actions are asked for, as on save', async () => {
        const provider = createProvider([valueResult('PendingValue', VALVE, SKOS_NOTATION)]);
        const actions = await provider.provideCodeActions(mockDoc, pumpRange, { diagnostics: [], triggerKind: 1, only: vscode.CodeActionKind.SourceFixAll } as any);

        expect(actions.map(action => [action.title, action.kind, action.command?.arguments])).toEqual([
            ['Fix all IRI and value issues', TurtleCodeActionsProvider.fixAllKind, [mockDoc.uri]]
        ]);
    });

    it('offers no fix-all source action without fixable results', async () => {
        const provider = createProvider([valueResult('ValueCollision', VALVE, SKOS_NOTATION)]);
        const actions = await provider.provideCodeActions(mockDoc, pumpRange, { diagnostics: [], triggerKind: 1, only: vscode.CodeActionKind.SourceFixAll } as any);

        expect(actions).toEqual([]);
    });
});
