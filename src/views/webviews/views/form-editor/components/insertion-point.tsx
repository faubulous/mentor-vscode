import { KeyboardEvent, MouseEvent, useRef } from 'react';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useMenu } from '../hooks/use-menu';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { ContextMenuActions } from '../state/context-menu-target';
import { Menu } from './menu';
import { useKeyLabels } from '../state/form-editor-context';

/**
 * The distance the insert menu opens left of the pointer, so the pointer stands over its items.
 */
const MENU_OFFSET = 16;

/**
 * Properties of the {@link InsertionPoint} component.
 */
/**
 * The commands of the menu of an insertion point.
 */
export type InsertionPointActions = Pick<ContextMenuActions, 'revealInEditor' | 'insertResource' | 'insertComment' | 'paste'>;

export interface InsertionPointProps {
	/**
	 * The accessible name of the gap: the blocks it stands between, and the key that opens its menu.
	 */
	label: string;

	/**
	 * What the menu of the gap does there: reveal the place in the source, insert a resource or a
	 * comment, and paste resources.
	 */
	actions: InsertionPointActions;

	/**
	 * Whether a card dragged over the list drops here, which shows the line of the gap.
	 */
	dropTarget?: boolean;
}

/**
 * The space between two blocks of the form, or before the first or after the last, where a comment
 * or a resource is inserted. It looks empty until the pointer or the focus is on it, which shows a
 * bar across the column, in the accent while it has the focus or its menu is open. A click opens
 * its menu at the pointer, as a right-click does, Enter, Space or Shift+F10 at the start of the
 * column: Reveal in Editor, Insert Resource, which starts a card that asks for its type, Insert
 * Comment, opened for editing, and Paste. The gap takes no Tab stop; Ctrl+↑/↓ reach it. Where a
 * dragged card drops, it shows its line in the accent.
 * @param props The name of the gap, what its menu does and whether a dragged card drops there.
 * @returns The gap.
 */
export function InsertionPoint({ label, actions, dropTarget = false }: InsertionPointProps): React.JSX.Element {
	const keyLabels = useKeyLabels();
	const menu = useMenu();
	const gapRef = useRef<HTMLDivElement>(null);
	const open = menu.placement !== undefined;

	const openAt = (x: number): void => {
		const gap = gapRef.current?.getBoundingClientRect();

		if (gap) {
			menu.openAtPoint(Math.max(gap.left, Math.min(x, gap.right)), gap.bottom);
		}
	};

	const handleClick = (event: MouseEvent<HTMLDivElement>): void => {
		if (open) {
			menu.close(true);
		} else {
			openAt(event.clientX - MENU_OFFSET);
		}
	};

	const handleContextMenu = (event: MouseEvent<HTMLDivElement>): void => {
		event.preventDefault();
		event.stopPropagation();
		openAt(event.clientX - MENU_OFFSET);
	};

	useFormEditorCommand(gapRef, (command, target) => {
		if (command !== 'openMenu' || target !== gapRef.current) {
			return false;
		}

		openAt(-Infinity);

		return true;
	});

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if ((event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) {
			event.preventDefault();
			event.stopPropagation();
			openAt(-Infinity);
		}
	};

	return (
		<div
			ref={gapRef}
			className={`insertion-point${open ? ' is-open' : ''}${dropTarget ? ' is-drop-target' : ''}`}
			role="button"
			tabIndex={-1}
			aria-label={label}
			aria-haspopup="menu"
			aria-expanded={open}
			onClick={handleClick}
			onContextMenu={handleContextMenu}
			onKeyDown={handleKeyDown}
		>
			<Menu control={menu} label="Insert" groups={getContextMenuGroups({ kind: 'gap', actions }, keyLabels)} />
		</div>
	);
}
