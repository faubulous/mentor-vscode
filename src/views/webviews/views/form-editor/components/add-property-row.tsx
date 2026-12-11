import { FormEvent, MouseEvent, useRef } from 'react';
import { VscodeTextfield } from '@vscode-elements/elements';
import { AddPropertyActions } from '../hooks/use-add-property-actions';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useMenu } from '../hooks/use-menu';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { Menu } from './menu';
import { useKeyLabels } from '../state/form-editor-context';

/**
 * Properties of the {@link AddPropertyRow} component.
 */
export interface AddPropertyRowProps {
	/**
	 * Opens a row for a new property above the Add property row, with the text typed so far as its
	 * predicate, which takes the focus.
	 * @param text The text typed.
	 */
	onAddProperty: (text: string) => void;

	/**
	 * Opens a comment at the end of the card, as `#` typed into the row does; absent where the card
	 * takes no comment.
	 */
	onTypeComment?: () => void;

	/**
	 * The commands of the context menu of the row.
	 */
	actions: AddPropertyActions;
}

/**
 * The empty row that ends an expanded card that can be written, under the line of a row: the field
 * of its predicate with Add property as its placeholder, and nothing else. The first character typed opens a row for a new property above it with that text, which takes the
 * focus, so the row stays empty; `#` opens a comment at the end of the card instead. It is a Tab
 * stop, and Ctrl+↑ and Ctrl+↓ stop at it in either column. A right-click on the row, or Shift+F10
 * in it, opens its context menu.
 * @param props What typing into the row opens, and the commands of its menu.
 * @returns The row.
 */
export function AddPropertyRow({ onAddProperty, onTypeComment, actions }: AddPropertyRowProps): React.JSX.Element {
	const keyLabels = useKeyLabels();
	const rowRef = useRef<HTMLDivElement>(null);
	const fieldRef = useRef<VscodeTextfield>(null);
	const menu = useMenu({ textFieldsIn: '.add-property-row' });

	useFormEditorCommand(rowRef, (command, target) => {
		const row = rowRef.current;

		if (command !== 'openMenu' || !row || target.closest('.add-property-row') !== row) {
			return false;
		}

		menu.openBelow(row);

		return true;
	});

	const handleInput = (event: FormEvent<VscodeTextfield>): void => {
		const text = event.currentTarget.value;

		event.currentTarget.value = '';

		if (text.startsWith('#') && onTypeComment) {
			onTypeComment();
		} else if (text !== '') {
			onAddProperty(text);
		}
	};

	// A click anywhere on the row puts the focus into its field.
	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		if (event.target !== fieldRef.current) {
			fieldRef.current?.focus();
		}
	};

	return (
		<div ref={rowRef} className="add-property-row" onClick={handleClick} onContextMenu={menu.openOnContextMenu}>
			<span className="row-gutter is-start">
				<Menu control={menu} label="Actions for Add property" groups={getContextMenuGroups({ kind: 'addProperty', actions }, keyLabels)} />
			</span>
			<div className="statement-cells">
				<span className="statement-predicate">
					<span className="combobox">
						<vscode-textfield
							ref={fieldRef}
							className="input-field is-predicate"
							value=""
							placeholder="Add property"
							aria-label="Add property"
							tabIndex={0}
							autocomplete="off"
							onInput={handleInput}
						/>
					</span>
				</span>
				<span className="statement-values" />
			</div>
		</div>
	);
}
