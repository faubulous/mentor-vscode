import { KeyboardEvent, MouseEvent, ReactNode, useEffect, useState } from 'react';
import { Editor } from '@milkdown/kit/core';
import { toggleEmphasisCommand, toggleInlineCodeCommand, toggleLinkCommand, toggleStrongCommand, wrapInHeadingCommand } from '@milkdown/kit/preset/commonmark';
import { setBlockType } from '@milkdown/kit/prose/commands';
import { EditorView } from '@milkdown/kit/prose/view';
import { $Command, callCommand } from '@milkdown/kit/utils';

/**
 * A formatting of the text the toolbar toggles.
 */
interface ToolbarFormat {
	/**
	 * The name of the mark of the formatting in the schema of the editor.
	 */
	mark: string;

	/**
	 * The name of the button.
	 */
	label: string;

	/**
	 * The keys that toggle the formatting in the text.
	 */
	shortcut: string;

	/**
	 * The codicon of the button.
	 */
	icon: string;

	/**
	 * The command that toggles the formatting of the selected text, whose key is known once the
	 * editor is created.
	 */
	command: $Command<unknown>;
}

/**
 * The formattings the toolbar toggles, in the order of their buttons.
 */
const TOOLBAR_FORMATS: readonly ToolbarFormat[] = [
	{ mark: 'strong', label: 'Bold', shortcut: 'Ctrl+B', icon: 'bold', command: toggleStrongCommand },
	{ mark: 'emphasis', label: 'Italic', shortcut: 'Ctrl+I', icon: 'italic', command: toggleEmphasisCommand },
	{ mark: 'inlineCode', label: 'Code', shortcut: 'Ctrl+E', icon: 'code', command: toggleInlineCodeCommand }
];

/**
 * The levels of the headings the toolbar turns lines into, as the headings of a comment are styled.
 */
const HEADING_LEVELS: readonly number[] = [1, 2, 3];

/**
 * Properties of the {@link MarkdownToolbar} component.
 */
export interface MarkdownToolbarProps {
	/**
	 * The editor the toolbar formats the text of.
	 */
	editor: Editor;

	/**
	 * The view of the editor, which holds the selection.
	 */
	view: EditorView;

	/**
	 * Whether the toolbar offers headings.
	 */
	headings: boolean;

	/**
	 * How often the toolbar was hidden, which ends the typing of a link address.
	 */
	hides: number;
}

/**
 * The toolbar over the selected text of a Markdown editor: buttons that turn the lines of the
 * selection into headings of a level and back into text, where the text takes headings, buttons that toggle bold, italic and
 * code, each pressed while the selection has what it toggles, and one that links the selection to
 * an address typed in its place, or removes the link of a linked selection. The buttons leave the
 * focus and the selection in the text.
 * @param props The editor and its view.
 * @returns The buttons, or the field of the link address.
 */
export function MarkdownToolbar({ editor, view, headings, hides }: MarkdownToolbarProps): React.JSX.Element {
	const [linking, setLinking] = useState(false);
	const run = <T,>(command: $Command<T>, payload?: T): void => {
		editor.action(callCommand(command.key, payload));
	};

	useEffect(() => {
		setLinking(false);
	}, [hides]);

	if (linking) {
		return (
			<LinkAddressField
				onDone={href => {
					setLinking(false);

					if (href) {
						run(toggleLinkCommand, { href });
					}

					view.focus();
				}}
			/>
		);
	}

	const linked = _hasMark(view, 'link');
	const blockLevel = _blockLevelOf(view);

	return (
		<>
			{headings && HEADING_LEVELS.map(level => {
				const pressed = blockLevel === level;

				return (
					<ToolbarButton
						key={level}
						label={`Heading ${level}`}
						title={`Heading ${level} (Ctrl+Alt+${level})`}
						pressed={pressed}
						disabled={!pressed && !_canBeHeading(view, level)}
						onPress={() => run(wrapInHeadingCommand, pressed ? 0 : level)}
					>
						<span className="markdown-toolbar-text">H{level}</span>
					</ToolbarButton>
				);
			})}
			{headings && <span className="markdown-toolbar-separator" aria-hidden="true" />}
			{TOOLBAR_FORMATS.map(format => (
				<ToolbarButton key={format.mark} label={format.label} title={`${format.label} (${format.shortcut})`} pressed={_hasMark(view, format.mark)} onPress={() => run(format.command)}>
					<vscode-icon name={format.icon} size={14}></vscode-icon>
				</ToolbarButton>
			))}
			<span className="markdown-toolbar-separator" aria-hidden="true" />
			<ToolbarButton label={linked ? 'Remove link' : 'Link'} title={linked ? 'Remove link' : 'Link'} pressed={linked} onPress={() => (linked ? run(toggleLinkCommand) : setLinking(true))}>
				<vscode-icon name="link" size={14}></vscode-icon>
			</ToolbarButton>
		</>
	);
}

/**
 * Properties of the {@link ToolbarButton} component.
 */
interface ToolbarButtonProps {
	/**
	 * The accessible name of the button.
	 */
	label: string;

	/**
	 * The tooltip of the button.
	 */
	title: string;

	/**
	 * Whether the selection has what the button toggles.
	 */
	pressed: boolean;

	/**
	 * Whether the button cannot act on the selection.
	 */
	disabled?: boolean;

	/**
	 * What the button shows: its codicon or its text.
	 */
	children: ReactNode;

	/**
	 * Called as the button is pressed.
	 */
	onPress: () => void;
}

/**
 * A button of the toolbar, which a click presses without taking the focus from the text.
 * @param props The button.
 * @returns The button.
 */
function ToolbarButton({ label, title, pressed, disabled = false, children, onPress }: ToolbarButtonProps): React.JSX.Element {
	const handleMouseDown = (event: MouseEvent<HTMLButtonElement>): void => {
		event.preventDefault();
	};

	return (
		<button type="button" className="icon-button markdown-toolbar-button" aria-label={label} aria-pressed={pressed} title={title} tabIndex={-1} disabled={disabled} onMouseDown={handleMouseDown} onClick={onPress}>
			{children}
		</button>
	);
}

/**
 * Properties of the {@link LinkAddressField} component.
 */
interface LinkAddressFieldProps {
	/**
	 * Called with the typed address on Enter, or without one on Escape.
	 * @param href The address, or `undefined` where none was given.
	 */
	onDone: (href: string | undefined) => void;
}

/**
 * The field the address of a link is typed into, in place of the buttons, with the focus: Enter
 * links the selection to it, Escape goes back to the text.
 * @param props What the field reports.
 * @returns The field.
 */
function LinkAddressField({ onDone }: LinkAddressFieldProps): React.JSX.Element {
	const [href, setHref] = useState('');

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
		if (event.key === 'Enter' || event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onDone(event.key === 'Enter' ? href.trim() || undefined : undefined);
		}
	};

	return (
		<input
			className="markdown-toolbar-link"
			aria-label="Link address"
			placeholder="Link address, Enter to add"
			value={href}
			autoFocus
			onChange={event => setHref(event.currentTarget.value)}
			onKeyDown={handleKeyDown}
		/>
	);
}

/**
 * Whether the selected text has a formatting.
 * @param view The view of the editor.
 * @param mark The name of the mark of the formatting.
 * @returns Whether some of the selected text has it.
 */
function _hasMark(view: EditorView, mark: string): boolean {
	const { from, to } = view.state.selection;
	const type = view.state.schema.marks[mark];

	return type !== undefined && view.state.doc.rangeHasMark(from, to, type);
}

/**
 * The level of the lines of the selection where they share one.
 * @param view The view of the editor.
 * @returns The level of the headings they are, 0 where they are text, or `undefined` where they
 * differ.
 */
function _blockLevelOf(view: EditorView): number | undefined {
	const { from, to } = view.state.selection;
	const levels = new Set<number>();

	view.state.doc.nodesBetween(from, to, node => {
		if (node.isTextblock) {
			levels.add(node.type.name === 'heading' ? Number(node.attrs.level) : 0);

			return false;
		}

		return true;
	});

	return levels.size === 1 ? [...levels][0] : undefined;
}

/**
 * Whether the lines of the selection can become headings of a level: a line that starts an item
 * of a list stays text.
 * @param view The view of the editor.
 * @param level The level.
 * @returns Whether they can.
 */
function _canBeHeading(view: EditorView, level: number): boolean {
	const heading = view.state.schema.nodes.heading;

	return heading !== undefined && setBlockType(heading, { level })(view.state);
}
