import { ResourceCardBodyData } from '../form-editor-model';
import { PastedProperty } from '@src/services/editing/statement-text-serializer';
import { EditOperation } from '@src/services/editing/edit-operation';
import { ContextMenuActions } from '../state/context-menu-target';
import { useFormEditorContext } from '../state/form-editor-context';
import { OperationWriter } from '../state/operation-writer';

/**
 * The commands of the menu of the Add property row of a card.
 */
export type AddPropertyActions = Pick<ContextMenuActions, 'revealInEditor' | 'paste'>;

/**
 * The commands of the menu of the Add property row of a card: Reveal in Editor, which shows the
 * last value the card writes, after which a new property goes, and Paste, which adds the
 * statements of a resource on the clipboard to the card, each value after those its predicate has.
 * @param cardBody The statements of the card.
 * @param version The version of the document the card is of.
 * @returns The commands; none that cannot be taken.
 */
export function useAddPropertyActions(cardBody: ResourceCardBodyData, version: number): AddPropertyActions {
	const { editing, readOnly, clipboard, onRevealOffset } = useFormEditorContext();
	const end = _lastAnchorOf(cardBody);
	const subject = cardBody.subject;

	const paste = editing && clipboard && !readOnly ? (): void => {
		void clipboard.readText()
			.then(text => clipboard.readPastedProperties(text))
			.then(properties => {
				if (properties && properties.length > 0) {
					editing.requestWrite(new OperationWriter(subject, version, _mergedInto(cardBody, properties)));
				}
			});
	} : undefined;

	return {
		revealInEditor: end !== undefined && onRevealOffset ? () => onRevealOffset(version, end) : undefined,
		paste
	};
}

/**
 * The offset of the last value a card writes.
 * @param cardBody The statements of the card.
 * @returns The offset, or `undefined` where the card writes no value.
 */
function _lastAnchorOf(cardBody: ResourceCardBodyData): number | undefined {
	const anchors = cardBody.predicates.flatMap(property => property.values.flatMap(value => value.anchor !== undefined && !value.inferred ? [value.anchor] : []));

	return anchors.length > 0 ? Math.max(...anchors) : undefined;
}

/**
 * The writes that add pasted properties to a card: a predicate the card has keeps its values, the
 * pasted ones after them, and a new predicate goes after the others.
 * @param cardBody The statements of the card.
 * @param properties The pasted properties.
 * @returns The operations.
 */
function _mergedInto(cardBody: ResourceCardBodyData, properties: readonly PastedProperty[]): EditOperation[] {
	return properties.map(({ predicate, values }) => {
		const written = cardBody.predicates.find(property => property.predicate.term.value === predicate)?.values ?? [];
		const kept = written.flatMap(value => value.anchor !== undefined && !value.inferred ? [{ kind: 'existing' as const, anchor: value.anchor }] : []);

		return { op: 'setValues', subject: cardBody.subject, predicate, values: [...kept, ...values] };
	});
}
