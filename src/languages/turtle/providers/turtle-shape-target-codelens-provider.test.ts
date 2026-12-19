import { afterEach, describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import { RdfDataFactory } from '@src/utilities/rdf';
import { DocumentShape } from '@src/services/validation/document-shape';
import { ShapeTargetFile } from '@src/services/validation/shape-target-file';
import { TurtleShapeTargetCodeLensProvider } from '@src/languages/turtle/providers/turtle-shape-target-codelens-provider';

const SHAPE_GRAPH = 'workspace:///shapes/plant.ttl';

const SHAPE_URI = vscode.Uri.parse('file:///workspace/shapes/plant.ttl');

const DATA_URI = vscode.Uri.parse('file:///workspace/plant.ttl');

const NOTEBOOK_CELL_URI = vscode.Uri.parse('vscode-notebook-cell:/workspace/notebook.mnb#cell');

const NODE_SHAPE: DocumentShape = {
	term: RdfDataFactory.namedNode('https://example.org/shapes#PumpShape'),
	isPropertyShape: false,
	label: 'PumpShape',
	ranges: [{ start: { line: 7, character: 0 }, end: { line: 7, character: 10 } }, { start: { line: 20, character: 0 }, end: { line: 20, character: 10 } }],
};

const PROPERTY_SHAPE: DocumentShape = {
	term: RdfDataFactory.blankNode('b1'),
	isPropertyShape: true,
	label: '[ sh:path serialNumber ]',
	ranges: [{ start: { line: 9, character: 17 }, end: { line: 9, character: 18 } }],
};

/**
 * Creates a target file with focus nodes on the given lines.
 */
function createTargetFile(lines: number[]): ShapeTargetFile {
	return {
		uri: DATA_URI,
		exceedsMaxGraphSize: false,
		targets: lines.map(line => ({
			term: RdfDataFactory.namedNode(`https://example.org/plant#p${line}`),
			label: `p${line}`,
			location: new vscode.Location(DATA_URI, new vscode.Range(line, 0, line, 3)),
		})),
	};
}

/**
 * Creates the provider over a shape document with the given shapes, profile shape graphs
 * and target files.
 */
function createProvider(options: { shapes?: DocumentShape[]; profileShapeGraphs?: string[]; targetFiles?: ShapeTargetFile[] } = {}) {
	const targetsChanged = new vscode.EventEmitter<void>();
	const context = { uri: SHAPE_URI, graphs: [SHAPE_GRAPH] };

	const contextService = { contexts: { [SHAPE_URI.toString()]: context, [NOTEBOOK_CELL_URI.toString()]: context } as Record<string, unknown> };
	const shapeTargetService = {
		getShapes: vi.fn(() => options.shapes ?? [NODE_SHAPE, PROPERTY_SHAPE]),
		getProfileShapeGraphs: vi.fn(() => options.profileShapeGraphs ?? [SHAPE_GRAPH]),
		getTargetFiles: vi.fn(async () => options.targetFiles ?? [createTargetFile([3, 4])]),
		onDidChangeTargets: targetsChanged.event,
	};

	const provider = new TurtleShapeTargetCodeLensProvider(contextService as any, shapeTargetService as any);

	return { provider, shapeTargetService, targetsChanged };
}

const document = (uri: vscode.Uri = SHAPE_URI) => ({ uri }) as vscode.TextDocument;

afterEach(() => {
	vi.useRealTimers();
	(vscode.window as any).visibleTextEditors = [];
});

describe('TurtleShapeTargetCodeLensProvider', () => {
	describe('provideCodeLenses', () => {
		test('puts one lens on the first subject position of each shape', () => {
			const { provider } = createProvider();
			const lenses = provider.provideCodeLenses(document());

			expect(lenses.map(lens => [lens.range.start.line, lens.range.start.character])).toEqual([[7, 0], [9, 17]]);
			expect(lenses.every(lens => lens.command === undefined)).toBe(true);
		});

		test('shows a single Unused lens in a shape document that no profile includes', () => {
			const { provider } = createProvider({ profileShapeGraphs: [] });
			const lenses = provider.provideCodeLenses(document());

			expect(lenses).toHaveLength(1);
			expect(lenses[0].range.start.line).toBe(0);
			expect(lenses[0].command).toMatchObject({ title: 'Unused', command: 'mentor.command.openSettings', arguments: ['authoring.profiles'] });
		});

		test('shows nothing in documents without shapes, without a context or in notebook cells', () => {
			expect(createProvider({ shapes: [] }).provider.provideCodeLenses(document())).toEqual([]);
			expect(createProvider().provider.provideCodeLenses(document(DATA_URI))).toEqual([]);
			expect(createProvider().provider.provideCodeLenses(document(NOTEBOOK_CELL_URI))).toEqual([]);
		});
	});

	describe('resolveCodeLens', () => {
		test('counts the focus nodes of a node shape and opens them in the References view', async () => {
			const { provider } = createProvider({ targetFiles: [createTargetFile([3, 4]), { ...createTargetFile([1]), uri: vscode.Uri.parse('file:///workspace/other.ttl') }] });
			const [lens] = provider.provideCodeLenses(document());
			const resolved = await provider.resolveCodeLens(lens);

			expect(resolved.command?.title).toBe('Targets 3 resources in 2 files');
			expect(resolved.command?.command).toBe('mentor.command.showShapeTargets');
			expect(resolved.command?.arguments).toEqual([{
				shapeGraphUri: SHAPE_GRAPH,
				termType: 'NamedNode',
				value: 'https://example.org/shapes#PumpShape',
				label: 'PumpShape',
				documentUri: SHAPE_URI.toString(),
				line: 7,
				character: 0,
			}]);
		});

		test('says that a property shape checks its focus nodes', async () => {
			const { provider } = createProvider({ targetFiles: [createTargetFile([3])] });
			const lenses = provider.provideCodeLenses(document());
			const resolved = await provider.resolveCodeLens(lenses[1]);

			expect(resolved.command?.title).toBe('Checks 1 resource in 1 file');
			expect(resolved.command?.arguments?.[0]).toMatchObject({ termType: 'BlankNode', value: 'b1' });
		});

		test('shows a shape without focus nodes as plain text', async () => {
			const { provider } = createProvider({ targetFiles: [] });
			const [lens] = provider.provideCodeLenses(document());
			const resolved = await provider.resolveCodeLens(lens);

			expect(resolved.command).toEqual({ title: 'No targets', command: '' });
		});
	});

	describe('onDidChangeCodeLenses', () => {
		test('refreshes once per burst of target changes while a shape document is visible', () => {
			vi.useFakeTimers();

			const { provider, targetsChanged } = createProvider();
			const refreshed = vi.fn();

			provider.onDidChangeCodeLenses(refreshed);
			(vscode.window as any).visibleTextEditors = [{ document: document() }];

			targetsChanged.fire();
			targetsChanged.fire();
			vi.advanceTimersByTime(300);

			expect(refreshed).toHaveBeenCalledTimes(1);
		});

		test('does not refresh while no shape document is visible', () => {
			vi.useFakeTimers();

			const { provider, targetsChanged } = createProvider();
			const refreshed = vi.fn();

			provider.onDidChangeCodeLenses(refreshed);
			(vscode.window as any).visibleTextEditors = [{ document: document(DATA_URI) }];

			targetsChanged.fire();
			vi.advanceTimersByTime(300);

			expect(refreshed).not.toHaveBeenCalled();
		});
	});
});
