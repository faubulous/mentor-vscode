import { MouseEvent, RefObject, useState } from 'react';
import { ContextMenuActions, ContextMenuTarget } from '../state/context-menu-target';
import { useFormEditorContext } from '../state/form-editor-context';
import { ValueInputSelection } from '../state/value-input-selection';
import { useFormEditorCommand } from './use-form-editor-command';
import { MenuControl, useMenu } from './use-menu';

/**
 * What the menu of a value box acts on and with: the values, the caret and the callbacks of the box.
 */
export interface ValueBoxMenuInput {
	/**
	 * Holds the element of the box.
	 */
	boxRef: RefObject<HTMLSpanElement | null>;

	/**
	 * Holds the elements of the values, by their place.
	 */
	items: RefObject<(HTMLElement | null)[]>;

	/**
	 * Holds the input of the box, which Insert Resource puts the focus into.
	 */
	fieldRef: RefObject<HTMLElement | null>;

	/**
	 * The number of values the box edits, which stand before those inferred.
	 */
	editable: number;

	/**
	 * The number of values, inferred ones included.
	 */
	count: number;

	/**
	 * The gap the caret stands in.
	 */
	caret: number;

	/**
	 * The value the caret touches, where one does.
	 */
	touched: number | undefined;

	/**
	 * Whether the box only reads.
	 */
	readOnly: boolean;

	/**
	 * Replace the caret and the selection.
	 */
	setSelection: (selection: ValueInputSelection) => void;

	/**
	 * Remove a value the box edits by its place.
	 */
	removeAt: (position: number) => void;

	/**
	 * Put values on the clipboard by their places, where the box copies.
	 */
	onCopy?: (positions: readonly number[]) => void;

	/**
	 * Add the values pasted text states at a gap, where the box takes pasted values.
	 */
	onPaste?: (text: string, at: number) => void;

	/**
	 * Start a blank node at a gap, where the box takes blank nodes.
	 */
	onStartNode?: (at: number) => void;

	/**
	 * The commands of a value that reach beyond the box, by its place.
	 */
	valueActionsOf?: (position: number) => Pick<ContextMenuActions, 'revealInEditor' | 'goToDefinition' | 'copyIri'>;

	/**
	 * The commands of the box where no value is at the caret.
	 */
	boxActions?: Pick<ContextMenuActions, 'revealInEditor'>;
}

/**
 * The menu of a value box while it is open: the value it acts on, and the caret when it opened.
 */
interface OpenedMenu {
	/**
	 * The place of the value the menu acts on; absent where it acts on the box.
	 */
	position?: number;

	/**
	 * The gap the caret stood in when the menu opened, where the commands insert.
	 */
	caret: number;
}

/**
 * The context menu of a value box and what opens it.
 */
export interface ValueBoxMenu {
	/**
	 * The menu.
	 */
	control: MenuControl;

	/**
	 * What the menu acts on while it is open.
	 */
	target?: ContextMenuTarget;

	/**
	 * The place of the value the open menu acts on, which stays marked meanwhile.
	 */
	marked?: number;

	/**
	 * Open the menu on a right-click: on a value, which becomes the one the caret touches, or on the
	 * box, where no value is at the caret.
	 * @param event The right-click.
	 */
	onContextMenu: (event: MouseEvent<HTMLSpanElement>) => void;
}

/**
 * Keep the context menu of a value box, which a right-click and Shift+F10 open: on the value the
 * caret touches, or the one right-clicked, Reveal in Editor, Go to Definition, the two Insert
 * commands, the clipboard, Copy IRI and Remove; on a box with no value at the caret, Reveal in
 * Editor, the two Insert commands and Paste. The menu keeps what it acts on while it is open, as
 * the box loses its caret to the menu.
 * @param input The box.
 * @returns The menu.
 */
export function useValueBoxMenu(input: ValueBoxMenuInput): ValueBoxMenu {
	const { boxRef, items, count, caret, touched, setSelection } = input;
	const control = useMenu({ textFieldsIn: '.resource-values' });
	const [opened, setOpened] = useState<OpenedMenu>();
	const { clipboard } = useFormEditorContext();
	const readText = clipboard ? () => clipboard.readText() : undefined;

	useFormEditorCommand(boxRef, (command, target) => {
		if (command !== 'openMenu' || target.closest('.resource-values') !== boxRef.current) {
			return false;
		}

		setOpened({ position: touched, caret });
		control.openBelow(touched !== undefined ? items.current[touched] ?? target : target);

		return true;
	});

	const onContextMenu = (event: MouseEvent<HTMLSpanElement>): void => {
		const target = event.target as Element;
		const box = boxRef.current;
		const block = target.closest('.resource-values-block');

		// A box or a block nested in this one takes its own right-clicks.
		if (!box || target.closest('.resource-values') !== box || (block && box.contains(block))) {
			return;
		}

		const position = items.current.slice(0, count).findIndex(item => item?.contains(target));

		if (position >= 0) {
			setSelection(ValueInputSelection.at(position + 1));
		}

		setOpened(position >= 0 ? { position, caret: position + 1 } : { position: touched, caret });
		control.openOnContextMenu(event);
	};

	const open = control.placement !== undefined && opened !== undefined;

	return { control, target: open ? _targetOf(opened, input, readText) : undefined, marked: open ? opened.position : undefined, onContextMenu };
}

/**
 * The target of the open menu of a value box: the value it acts on, or the box.
 * @param opened What the menu acts on.
 * @param input The box.
 * @param readText Reads the text on the clipboard, where the form reaches it.
 * @returns The target.
 */
function _targetOf(opened: OpenedMenu, input: ValueBoxMenuInput, readText: (() => Promise<string>) | undefined): ContextMenuTarget {
	const { editable, readOnly, onPaste, onStartNode, onCopy, removeAt } = input;
	const { position, caret } = opened;
	const at = Math.min(caret, editable);
	const inserts: ContextMenuActions = readOnly ? {} : {
		insertResource: () => {
			input.setSelection(ValueInputSelection.at(caret));
			input.fieldRef.current?.focus();
		},
		insertBlankNode: onStartNode ? () => onStartNode(at) : undefined,
		paste: onPaste && readText ? () => void readText().then(text => onPaste(text, at)) : undefined
	};

	if (position === undefined) {
		return { kind: 'valueBox', actions: { ...input.boxActions, ...inserts } };
	}

	const inferred = position >= editable;
	const copy = onCopy ? () => onCopy([position]) : undefined;
	const remove = !inferred && !readOnly ? () => removeAt(position) : undefined;

	return {
		kind: 'value',
		inferred,
		side: position < caret ? 'before' : 'after',
		actions: {
			...input.valueActionsOf?.(position),
			...inserts,
			cut: copy && remove ? () => {
				copy();
				remove();
			} : undefined,
			copy,
			remove
		}
	};
}
