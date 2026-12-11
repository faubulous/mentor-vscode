import { KeyboardEvent, MouseEvent, useRef } from 'react';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useMenu } from '../hooks/use-menu';
import { Menu, MenuItemData } from './menu';

/**
 * The distance the insert menu opens left of the pointer, so the pointer stands over its items.
 */
const MENU_OFFSET = 16;

/**
 * Properties of the {@link InsertionPoint} component.
 */
export interface InsertionPointProps {
	/**
	 * The accessible name of the gap: the blocks it stands between, and the key that opens its menu.
	 */
	label: string;

	/**
	 * Inserts a comment at the gap, opened for editing.
	 */
	onInsertComment: () => void;

	/**
	 * Inserts a resource at the gap, with the text its type field starts with.
	 * @param typeText The text, naming the type the item stands for.
	 */
	onInsertResource: (typeText: string) => void;

	/**
	 * The text naming a type in the type field of a new resource.
	 * @param iri The IRI of the type.
	 * @returns The text.
	 */
	typeTextOf: (iri: string) => string;
}

/**
 * The kinds of resources the insert menu adds, each with the type its type field starts with and
 * the icon of its kind.
 */
const RESOURCE_KINDS: readonly { label: string; type: string; icon: string }[] = [
	{ label: 'Class', type: 'http://www.w3.org/2002/07/owl#Class', icon: 'mentor-rdf-class' },
	{ label: 'Property', type: 'http://www.w3.org/2002/07/owl#ObjectProperty', icon: 'mentor-rdf-object-property' },
	{ label: 'Individual', type: 'http://www.w3.org/2002/07/owl#NamedIndividual', icon: 'mentor-rdf-individual' }
];

/**
 * The space between two blocks of the form, or before the first or after the last, where a comment
 * or a resource is inserted. It looks empty until the pointer or the focus is on it, which shows a
 * bar across the column, in the accent while it has the focus or its menu is open. A click opens
 * the insert menu at the pointer, as a right-click does, Enter, Space or Shift+F10 at the start of
 * the column: a comment, opened for
 * editing, or a class, a property or an individual, whose new card starts with its type. The gap
 * takes no Tab stop; Ctrl+↑/↓ reach it.
 * @param props The name of the gap and what it inserts.
 * @returns The gap.
 */
export function InsertionPoint({ label, onInsertComment, onInsertResource, typeTextOf }: InsertionPointProps): React.JSX.Element {
	const menu = useMenu();
	const gapRef = useRef<HTMLDivElement>(null);
	const open = menu.placement !== undefined;

	const items: MenuItemData[][] = [
		[{ label: 'Comment', icon: 'comment', onSelect: onInsertComment }],
		RESOURCE_KINDS.map(kind => ({ label: kind.label, icon: kind.icon, onSelect: () => onInsertResource(typeTextOf(kind.type)) }))
	];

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
			className={`insertion-point${open ? ' is-open' : ''}`}
			role="button"
			tabIndex={-1}
			aria-label={label}
			aria-haspopup="menu"
			aria-expanded={open}
			onClick={handleClick}
			onContextMenu={handleContextMenu}
			onKeyDown={handleKeyDown}
		>
			<Menu control={menu} label="Insert" groups={items} />
		</div>
	);
}
