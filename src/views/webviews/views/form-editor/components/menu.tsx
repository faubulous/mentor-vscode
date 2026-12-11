import { FocusEvent, KeyboardEvent, MouseEvent, ReactNode, useLayoutEffect, useRef } from 'react';
import { MenuControl } from '../hooks/use-menu';
import { showInTopLayer } from './combobox';
import { ResourceIcon } from './resource-icon';

/**
 * An item of a menu.
 */
export interface MenuItemData {
	/**
	 * What the item does, as the menu names it.
	 */
	label: string;

	/**
	 * The key that does the same, shown on the right of the item.
	 */
	shortcut?: string;

	/**
	 * A remark on what the item does, shown muted on the right of the item where it has no key.
	 */
	detail?: string;

	/**
	 * The name of the icon shown before the label, a kind of resource in the colour of its kind.
	 */
	icon?: string;

	/**
	 * What is drawn before the label in place of the icon of a kind, as the icon of a view.
	 */
	graphic?: ReactNode;

	/**
	 * Whether the item is the current one of a choice, which it is drawn in the accent of; absent
	 * for an item that is no choice.
	 */
	checked?: boolean;

	/**
	 * Whether the item cannot be chosen where the menu is opened; it is shown, dimmed.
	 */
	disabled?: boolean;

	/**
	 * Do what the item does.
	 */
	onSelect: () => void;
}

/**
 * Properties of the {@link Menu} component.
 */
export interface MenuProps {
	/**
	 * Whether and where the menu is open, and what closes it.
	 */
	control: MenuControl;

	/**
	 * What the menu is called for assistive technology.
	 */
	label: string;

	/**
	 * The items, in groups that a rule separates; empty groups are left out.
	 */
	groups: readonly (readonly MenuItemData[])[];

	/**
	 * Whether the items start with a column that ticks the current choice, as the menu of a choice
	 * does, rather than drawing the current choice in the accent.
	 */
	ticks?: boolean;

	/**
	 * A class the menu takes besides its own, as the compact menu of the view dropdown does.
	 */
	className?: string;
}

/**
 * The keys that move the focus among the items of a menu, by the item they move it to.
 */
const MOVES: Readonly<Record<string, (index: number, count: number) => number>> = {
	ArrowDown: (index, count) => (index + 1) % count,
	ArrowUp: (index, count) => (index - 1 + count) % count,
	Home: () => 0,
	End: (_index, count) => count - 1
};

/**
 * A ⋮ menu while it is open: its items in groups under rules, each with its shortcut on the right,
 * in the top layer of the page under its button, or at the point of the right-click that opened it.
 * The current choice of a menu of a choice takes the focus, else the first item that can be chosen;
 * ↑ and ↓ move it round the items that can be
 * chosen, Home and End to the first and the last, and Enter or Space chooses one. Escape and Tab
 * close the menu and return the focus to where it was, as choosing an item does before the item
 * acts; the menu closes as well when the focus leaves it. Items that cannot be chosen where the menu
 * is opened are dimmed, not left out.
 * @param props The menu and its items.
 * @returns The menu, or nothing while it is closed.
 */
export function Menu({ control, label, groups, ticks = false, className }: MenuProps): React.JSX.Element | null {
	const menuRef = useRef<HTMLDivElement>(null);
	const placement = control.placement;
	const shown = groups.filter(group => group.length > 0);

	// The current choice, or else the first item that can be chosen, takes the focus as the menu
	// opens, and a menu at the pointer is moved back into the view where it runs past it.
	useLayoutEffect(() => {
		const menu = menuRef.current;

		if (!menu || !placement) {
			return;
		}

		if (placement.kind === 'point') {
			_keepInView(menu);
		}

		const items = _itemsOf(menu);

		(items.find(item => item.getAttribute('aria-checked') === 'true') ?? items[0])?.focus({ preventScroll: true });
	}, [placement]);

	if (!placement) {
		return null;
	}

	const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		// Keys pressed in the menu are its own: none reaches the row or the card it is opened from.
		event.stopPropagation();

		const move = MOVES[event.key];

		if (move) {
			event.preventDefault();
			_moveFocus(event.currentTarget, move);
		} else if (event.key === 'Escape' || event.key === 'Tab') {
			event.preventDefault();
			control.close(true);
		}
	};

	// The menu closes when the focus leaves it, unless it goes to the button, whose click closes it.
	const handleBlur = (event: FocusEvent<HTMLDivElement>): void => {
		const next = event.relatedTarget;

		if (!(next instanceof Node) || (!event.currentTarget.contains(next) && next !== control.buttonRef.current)) {
			control.close(false);
		}
	};

	const choose = (item: MenuItemData): void => {
		control.close(true);
		item.onSelect();
	};

	return (
		<div
			ref={element => {
				menuRef.current = element;
				showInTopLayer(element);
			}}
			popover="manual"
			role="menu"
			aria-label={label}
			className={`form-menu${placement.kind === 'point' ? ' is-at-point' : ''}${ticks ? ' has-ticks' : ''}${className ? ` ${className}` : ''}`}
			style={placement.kind === 'point' ? { left: placement.x, top: placement.y } : undefined}
			onKeyDown={handleKeyDown}
			onBlur={handleBlur}
			onMouseDown={_keepPointerEvent}
			onMouseUp={_keepPointerEvent}
			onClick={_keepPointerEvent}
			onDoubleClick={_keepPointerEvent}
			onContextMenu={_keepContextMenu}
		>
			{shown.map((group, index) => (
				<div key={index} role="group" className="form-menu-group">
					{group.map(item => (
						<button
							key={item.label}
							type="button"
							role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
							aria-checked={item.checked}
							className={`form-menu-item${item.checked ? ' is-checked' : ''}`}
							disabled={item.disabled}
							tabIndex={-1}
							onClick={() => choose(item)}
						>
							<span className="form-menu-label">
								{ticks && <span className="form-menu-tick">{item.checked && <vscode-icon name="check" size={12}></vscode-icon>}</span>}
								{item.icon && <span className="form-menu-icon"><ResourceIcon iconName={item.icon} size={15} /></span>}
								{item.graphic && <span className="form-menu-icon">{item.graphic}</span>}
								{item.label}
							</span>
							{item.shortcut && <span className="form-menu-key" aria-hidden="true">{item.shortcut}</span>}
							{!item.shortcut && item.detail && <span className="form-menu-key" aria-hidden="true">{item.detail}</span>}
						</button>
					))}
				</div>
			))}
		</div>
	);
}

/**
 * The items of a menu that can be chosen, in order.
 * @param menu The menu element.
 * @returns The items.
 */
function _itemsOf(menu: HTMLElement): HTMLButtonElement[] {
	return Array.from(menu.querySelectorAll<HTMLButtonElement>('.form-menu-item:not(:disabled)'));
}

/**
 * Move the focus from the item that has it to another that can be chosen.
 * @param menu The menu element.
 * @param move Gives the index of the item the focus goes to.
 */
function _moveFocus(menu: HTMLElement, move: (index: number, count: number) => number): void {
	const items = _itemsOf(menu);

	if (items.length === 0) {
		return;
	}

	const index = items.indexOf(document.activeElement as HTMLButtonElement);

	items[move(index < 0 ? -1 : index, items.length)]?.focus({ preventScroll: true });
}

/**
 * Move a menu that runs past the right or the bottom edge of the viewport back into it: to the left
 * of the pointer, and above it.
 * @param menu The menu element.
 */
function _keepInView(menu: HTMLElement): void {
	const bounds = menu.getBoundingClientRect();
	const overflowRight = bounds.right - document.documentElement.clientWidth;
	const overflowBottom = bounds.bottom - document.documentElement.clientHeight;

	if (overflowRight > 0) {
		menu.style.left = `${bounds.left - Math.min(bounds.width, bounds.left)}px`;
	}

	if (overflowBottom > 0) {
		menu.style.top = `${bounds.top - Math.min(bounds.height, bounds.top)}px`;
	}
}

/**
 * Keep a press or a click in a menu from what holds the menu, as a box of values or a row, which
 * would act on it as on a press of its own and take the focus from the menu.
 * @param event The event.
 */
function _keepPointerEvent(event: MouseEvent<HTMLDivElement>): void {
	event.stopPropagation();
}

/**
 * Keep a right-click in a menu from what holds the menu, whose own menu would open, and from the
 * browser.
 * @param event The right-click.
 */
function _keepContextMenu(event: MouseEvent<HTMLDivElement>): void {
	event.preventDefault();
	event.stopPropagation();
}
