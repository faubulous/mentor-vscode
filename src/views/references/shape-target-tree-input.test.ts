import { describe, expect, test } from 'vitest';
import * as vscode from 'vscode';
import { RdfDataFactory } from '@src/utilities/rdf';
import { ShapeTargetFile } from '@src/services/validation/shape-target-file';
import { ShapeTargetTreeInput } from '@src/views/references/shape-target-tree-input';
import { ShapeTargetTreeProvider } from '@src/views/references/shape-target-tree-provider';

const SHAPE_LOCATION = new vscode.Location(vscode.Uri.parse('file:///workspace/shapes/plant.ttl'), new vscode.Position(7, 0));

/**
 * Creates a target file with focus nodes on the given lines.
 */
function createTargetFile(path: string, lines: number[], exceedsMaxGraphSize = false): ShapeTargetFile {
	const uri = vscode.Uri.parse(`file:///workspace/${path}`);

	return {
		uri,
		exceedsMaxGraphSize,
		targets: lines.map(line => ({
			term: RdfDataFactory.namedNode(`https://example.org/plant#p${line}`),
			label: `p${line}`,
			location: new vscode.Location(uri, new vscode.Range(line, 0, line, 3)),
		})),
	};
}

const FILES = [createTargetFile('plant.ttl', [3, 4]), createTargetFile('large.ttl', [10], true)];

describe('ShapeTargetTreeInput', () => {
	test('describes the number of focus nodes and files', () => {
		expect(ShapeTargetTreeInput.describeCount(FILES)).toBe('3 resources in 2 files');
		expect(ShapeTargetTreeInput.describeCount([createTargetFile('plant.ttl', [3])])).toBe('1 resource in 1 file');
	});

	test('resolves to a tree of the target files with a count message', async () => {
		const input = new ShapeTargetTreeInput('Targets of PumpShape', SHAPE_LOCATION, async () => FILES);
		const model = await input.resolve();

		expect(model.message).toBe('3 resources in 2 files');
		expect(model.provider.getChildren()).toEqual(FILES);
		expect(input.contextValue).toBe('mentorShapeTargets');
	});

	test('says when a shape has no targets', async () => {
		const model = await new ShapeTargetTreeInput('Targets of PumpShape', SHAPE_LOCATION, async () => []).resolve();

		expect(model.message).toBe('No targets.');
	});

	test('runs the same search again from another location', async () => {
		const input = new ShapeTargetTreeInput('Targets of PumpShape', SHAPE_LOCATION, async () => FILES);
		const location = new vscode.Location(SHAPE_LOCATION.uri, new vscode.Position(9, 0));
		const next = input.with(location);

		expect(next.title).toBe(input.title);
		expect(next.location).toBe(location);
		expect((await next.resolve()).message).toBe('3 resources in 2 files');
	});
});

describe('ShapeTargetTreeProvider', () => {
	test('shows files with their target count and focus nodes that open at their position', () => {
		const provider = new ShapeTargetTreeProvider(FILES);
		const fileItem = provider.getTreeItem(FILES[0]);
		const largeItem = provider.getTreeItem(FILES[1]);
		const targetItem = provider.getTreeItem(FILES[0].targets[1]);

		expect(fileItem.resourceUri).toBe(FILES[0].uri);
		expect(fileItem.description).toBe('2 targets');
		expect(largeItem.description).toBe('1 target, skipped: too large');
		expect(targetItem.label).toBe('p4');
		expect(targetItem.description).toBe('line 5');
		expect(targetItem.command).toMatchObject({ command: 'vscode.open', arguments: [FILES[0].uri, { selection: FILES[0].targets[1].location.range }] });
	});

	test('nests the focus nodes under their file', () => {
		const provider = new ShapeTargetTreeProvider(FILES);

		expect(provider.getChildren(FILES[0])).toEqual(FILES[0].targets);
		expect(provider.getChildren(FILES[0].targets[0])).toEqual([]);
		expect(provider.getParent(FILES[1].targets[0])).toBe(FILES[1]);
		expect(provider.getParent(FILES[1])).toBeUndefined();
	});

	test('moves between the focus nodes across files, wrapping around', () => {
		const provider = new ShapeTargetTreeProvider(FILES);
		const [first, second] = FILES[0].targets;
		const last = FILES[1].targets[0];

		expect(provider.next(first)).toBe(second);
		expect(provider.next(second)).toBe(last);
		expect(provider.next(last)).toBe(first);
		expect(provider.previous(first)).toBe(last);
		expect(provider.next(FILES[1])).toBe(first);
	});

	test('finds the focus node nearest to a position', () => {
		const provider = new ShapeTargetTreeProvider(FILES);

		expect(provider.nearest(FILES[0].uri, new vscode.Position(4, 2))).toBe(FILES[0].targets[1]);
		expect(provider.nearest(FILES[0].uri, new vscode.Position(0, 0))).toBe(FILES[0].targets[0]);
		expect(provider.nearest(vscode.Uri.parse('file:///workspace/none.ttl'), new vscode.Position(0, 0))).toBeUndefined();
	});
});
