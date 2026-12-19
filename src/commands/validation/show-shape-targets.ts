import * as vscode from 'vscode';
import { container } from 'tsyringe';
import { ServiceToken } from '@src/services/tokens';
import { ShapeTargetService } from '@src/services/validation/shape-target-service';
import { RdfDataFactory } from '@src/utilities/rdf';
import { SymbolTree } from '@src/views/references/symbol-tree';
import { ShapeTargetTreeInput } from '@src/views/references/shape-target-tree-input';
import { ShowShapeTargetsArguments } from './show-shape-targets-arguments';

/**
 * Lists the focus nodes a shape validates in the References view, grouped by document.
 * Without the built-in References view, the focus nodes are shown in a peek instead.
 */
export const showShapeTargets = {
	id: 'mentor.command.showShapeTargets',
	handler: async (args: ShowShapeTargetsArguments) => {
		const service = container.resolve<ShapeTargetService>(ServiceToken.ShapeTargetService);
		const shape = args.termType === 'BlankNode' ? RdfDataFactory.blankNode(args.value) : RdfDataFactory.namedNode(args.value);
		const location = new vscode.Location(vscode.Uri.parse(args.documentUri), new vscode.Position(args.line, args.character));
		const input = new ShapeTargetTreeInput(`Targets of ${args.label}`, location, () => service.getTargetFiles(args.shapeGraphUri, shape));
		const symbolTree = await getSymbolTree();

		if (symbolTree) {
			symbolTree.setInput(input);
			return;
		}

		const files = await service.getTargetFiles(args.shapeGraphUri, shape);
		const locations = files.flatMap(file => file.targets.map(target => target.location));

		await vscode.commands.executeCommand('editor.action.peekLocations', location.uri, location.range.start, locations, 'peek');
	}
};

/**
 * Gets the API of the built-in References view, activating it if needed.
 * @returns The API, or `undefined` if the References view is not installed.
 */
async function getSymbolTree(): Promise<SymbolTree | undefined> {
	const extension = vscode.extensions.getExtension<SymbolTree>('vscode.references-view');

	if (!extension) {
		return undefined;
	}

	return extension.isActive ? extension.exports : await extension.activate();
}
