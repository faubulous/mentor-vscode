import { afterEach, describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import { RdfDataFactory } from '@src/utilities/rdf';
import { ShapeTargetFile } from '@src/services/validation/shape-target-file';

const { mockShapeTargetService } = vi.hoisted(() => ({
	mockShapeTargetService: { getTargetFiles: vi.fn() },
}));

vi.mock('tsyringe', () => ({
	container: { resolve: vi.fn(() => mockShapeTargetService) },
	injectable: () => (target: unknown) => target,
	inject: () => () => undefined,
	singleton: () => (target: unknown) => target,
}));

import { showShapeTargets } from '@src/commands/validation/show-shape-targets';
import { ShapeTargetTreeInput } from '@src/views/references/shape-target-tree-input';

const DATA_URI = vscode.Uri.parse('file:///workspace/plant.ttl');

const TARGET_FILE: ShapeTargetFile = {
	uri: DATA_URI,
	exceedsMaxGraphSize: false,
	targets: [{
		term: RdfDataFactory.namedNode('https://example.org/plant#p1'),
		label: 'p1',
		location: new vscode.Location(DATA_URI, new vscode.Range(3, 0, 3, 5)),
	}],
};

const ARGS = {
	shapeGraphUri: 'workspace:///shapes/plant.ttl',
	termType: 'BlankNode' as const,
	value: 'b1',
	label: '[ sh:path serialNumber ]',
	documentUri: 'file:///workspace/shapes/plant.ttl',
	line: 9,
	character: 17,
};

afterEach(() => {
	vi.restoreAllMocks();
	mockShapeTargetService.getTargetFiles.mockReset();
});

describe('showShapeTargets', () => {
	test('shows the targets of the shape in the References view', async () => {
		const setInput = vi.fn();

		vi.spyOn(vscode.extensions, 'getExtension').mockReturnValue({ isActive: true, exports: { setInput } } as unknown as vscode.Extension<unknown>);
		mockShapeTargetService.getTargetFiles.mockResolvedValue([TARGET_FILE]);

		await showShapeTargets.handler(ARGS);

		const input = setInput.mock.calls[0][0] as ShapeTargetTreeInput;

		expect(input.title).toBe('Targets of [ sh:path serialNumber ]');
		expect(input.location.uri.toString()).toBe(ARGS.documentUri);
		expect(input.location.range.start).toMatchObject({ line: 9, character: 17 });
		expect((await input.resolve()).message).toBe('1 resource in 1 file');
		expect(mockShapeTargetService.getTargetFiles).toHaveBeenCalledWith(ARGS.shapeGraphUri, RdfDataFactory.blankNode('b1'));
	});

	test('activates the References view before using it', async () => {
		const setInput = vi.fn();
		const activate = vi.fn(async () => ({ setInput }));

		vi.spyOn(vscode.extensions, 'getExtension').mockReturnValue({ isActive: false, activate } as unknown as vscode.Extension<unknown>);

		await showShapeTargets.handler(ARGS);

		expect(activate).toHaveBeenCalled();
		expect(setInput).toHaveBeenCalledTimes(1);
	});

	test('peeks the targets without the References view', async () => {
		const executeCommand = vi.spyOn(vscode.commands, 'executeCommand');

		vi.spyOn(vscode.extensions, 'getExtension').mockReturnValue(undefined);
		mockShapeTargetService.getTargetFiles.mockResolvedValue([TARGET_FILE]);

		await showShapeTargets.handler(ARGS);

		expect(executeCommand).toHaveBeenCalledWith('editor.action.peekLocations', expect.anything(), expect.anything(), [TARGET_FILE.targets[0].location], 'peek');
	});
});
