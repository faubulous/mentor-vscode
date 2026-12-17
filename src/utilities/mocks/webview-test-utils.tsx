import { expect } from 'vitest';
import { ReactElement } from 'react';
import { RenderResult, act, fireEvent, render, within } from '@testing-library/react';
import { WebviewMessage } from '@src/views/webviews/webview-messaging';
import { FormEditorCommand } from '@src/views/webviews/views/form-editor/form-editor-command';
import { runFormEditorCommand } from '@src/views/webviews/views/form-editor/hooks/use-form-editor-command';

/**
 * The tags of the VS Code web components the webviews render. In jsdom they are registered as
 * plain elements that carry a `value` and a `checked` property, so React can render and query
 * them; what the real components do with those properties is not under test here.
 */
const VSCODE_ELEMENT_TAGS = [
	'vscode-badge',
	'vscode-button',
	'vscode-checkbox',
	'vscode-checkbox-group',
	'vscode-context-menu',
	'vscode-context-menu-item',
	'vscode-divider',
	'vscode-icon',
	'vscode-label',
	'vscode-option',
	'vscode-progress-ring',
	'vscode-radio',
	'vscode-radio-group',
	'vscode-scrollable',
	'vscode-single-select',
	'vscode-tab-header',
	'vscode-tab-panel',
	'vscode-tabs',
	'vscode-textarea',
	'vscode-textfield',
	'vscode-toolbar-button',
	'vscode-toolbar-container'
];

/**
 * The extension host as a webview under test sees it: the messages the webview posted, and a
 * way to send it a message.
 */
export interface WebviewTestHost<M extends WebviewMessage = WebviewMessage> {
	/**
	 * The messages the webview posted, in order.
	 */
	posted: M[];

	/**
	 * Deliver a message to the webview, as the host does.
	 * @param message The message.
	 */
	receive(message: M): void;

	/**
	 * The state the webview persisted last.
	 */
	state: unknown;
}

/**
 * A stand-in for a VS Code web component: a plain element with the properties the components
 * are read and written through. A checkbox toggles and announces a change when clicked, as the
 * real one does.
 */
class VscodeElementStub extends HTMLElement {
	/**
	 * Resolves once the element rendered, as it does for a Lit element; the stub renders nothing.
	 */
	readonly updateComplete: Promise<boolean> = Promise.resolve(true);

	/**
	 * The items of a context menu, under the name of the property of `VscodeContextMenu` that holds
	 * them: React sets the `data` prop as this property where the element has one, so tests can read
	 * the items, and as a string attribute otherwise.
	 */
	data: unknown = undefined;

	/**
	 * Create the element and give a checkbox its click behaviour.
	 */
	constructor() {
		super();

		if (this.tagName.toLowerCase() === 'vscode-checkbox') {
			this.addEventListener('click', () => {
				this.checked = !this.checked;
				this.dispatchEvent(new Event('change', { bubbles: true }));
			});
		}
	}

	/**
	 * The value of the element, kept in its `value` attribute.
	 * @returns The value.
	 */
	get value(): string {
		return this.getAttribute('value') ?? '';
	}

	set value(value: string) {
		this.setAttribute('value', String(value));
	}

	/**
	 * Whether the element is checked, kept in its `checked` attribute.
	 * @returns `true` when checked.
	 */
	get checked(): boolean {
		return this.hasAttribute('checked');
	}

	set checked(checked: boolean) {
		if (checked) {
			this.setAttribute('checked', '');
		} else {
			this.removeAttribute('checked');
		}
	}
}

/**
 * The sink the stubbed VS Code API currently posts to. The API object itself is acquired once
 * per page and cached by the webview host, so the sink is swapped rather than the API.
 */
let currentHost: WebviewTestHost | undefined;

/**
 * Register the VS Code web components as plain elements, once per page. As jsdom lays nothing out,
 * scrolling an element into view does nothing.
 */
export function registerVscodeElements(): void {
	for (const tag of VSCODE_ELEMENT_TAGS) {
		if (!customElements.get(tag)) {
			customElements.define(tag, class extends VscodeElementStub { });
		}
	}

	Element.prototype.scrollIntoView ??= () => undefined;
}

/**
 * Install a stub of the VS Code webview API on the page and start a fresh host for it. Messages
 * sent to the webview arrive through the `message` event of the window, as they do in VS Code.
 * @returns The host, which records what the webview posts.
 */
export function installWebviewHost<M extends WebviewMessage = WebviewMessage>(): WebviewTestHost<M> {
	const host: WebviewTestHost<M> = {
		posted: [],
		state: undefined,
		receive: message => {
			window.dispatchEvent(new MessageEvent('message', { data: message }));
		}
	};

	currentHost = host as WebviewTestHost;

	const page = window as unknown as { acquireVsCodeApi?: () => unknown };

	page.acquireVsCodeApi ??= () => ({
		postMessage: (message: WebviewMessage) => currentHost?.posted.push(message),
		getState: () => currentHost?.state,
		setState: (state: unknown) => {
			if (currentHost) {
				currentHost.state = state;
			}
		}
	});

	return host;
}

/**
 * Render a webview component in jsdom with the VS Code API and web components stubbed. Call it
 * from a test file that runs in the jsdom environment (`// @vitest-environment jsdom`).
 * @param ui The component to render.
 * @returns The render result together with the host recording the component's messages.
 */
export function renderWebview<M extends WebviewMessage = WebviewMessage>(ui: ReactElement): RenderResult & { host: WebviewTestHost<M> } {
	registerVscodeElements();

	const host = installWebviewHost<M>();

	return { ...render(ui), host };
}

/**
 * Lay an element over the whole page, above everything laid out in it, as the cards and bars after
 * a popup would be; only what is in the top layer of the page stays in view over it.
 * @returns The element, which the test removes again.
 */
export function coverPage(): HTMLElement {
	const cover = document.createElement('div');

	cover.style.cssText = 'position: fixed; inset: 0; z-index: 1000; background: black;';
	document.body.append(cover);

	return cover;
}

/**
 * Type a text into a field, as the user does: a native text field or text area takes it as React
 * sees a change, a VS Code text field as the input event the component announces.
 * @param field The field.
 * @param text The text the field holds afterwards.
 */
export function typeInto(field: HTMLElement, text: string): void {
	if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) {
		fireEvent.change(field, { target: { value: text } });

		return;
	}

	(field as HTMLInputElement).value = text;
	fireEvent.input(field);
}

/**
 * Type the text of the values of a row into its editor, as the user does: the editor takes the
 * focus, the text replaces what it held, and the caret stands after it.
 * @param editor The editor of the values.
 * @param text The text the editor holds afterwards.
 */
export async function typeValueText(editor: HTMLElement, text: string): Promise<void> {
	await act(async () => {
		editor.focus();
		editor.textContent = text;

		const node = editor.firstChild;

		editor.ownerDocument.getSelection()?.collapse(node ?? editor, node ? text.length : 0);
		fireEvent.input(editor);
	});
}

/**
 * Apply the text of the values of a row, as the focus leaving its editor does, and wait until the
 * text is read and written.
 * @param editor The editor of the values.
 */
export async function applyValueText(editor: HTMLElement): Promise<void> {
	await act(async () => {
		editor.blur();
		await _settleReads();
	});
}

/**
 * Type the text of the values of a row into its editor and press Enter, as the user does, and wait
 * until the text is read and written.
 * @param editor The editor of the values.
 * @param text The text.
 */
export async function enterValueText(editor: HTMLElement, text: string): Promise<void> {
	await typeValueText(editor, text);
	await act(async () => {
		fireEvent.keyDown(editor, { key: 'Enter' });
		await _settleReads();
	});
}

/**
 * Wait until the texts of values handed to the host are read and the reads are taken.
 */
async function _settleReads(): Promise<void> {
	for (let turn = 0; turn < 5; turn++) {
		await Promise.resolve();
	}
}

/**
 * Press keys in a field one after another, as the user does, each a key name such as `ArrowLeft`
 * or a key with its modifiers, such as `{ key: 'ArrowLeft', shiftKey: true }`.
 * @param field The field.
 * @param keys The keys.
 */
export async function pressKeys(field: HTMLElement, ...keys: (string | KeyboardEventInit)[]): Promise<void> {
	for (const key of keys) {
		await act(async () => {
			fireEvent.keyDown(field, typeof key === 'string' ? { key } : key);
		});
	}
}

/**
 * Run a command of the form editor on an element, as VS Code does through the host when its key is
 * pressed or it is picked in the Command Palette.
 * @param command The command.
 * @param target The element the command starts from; the one with the focus by default.
 * @returns Whether an element acted on the command.
 */
export async function runCommand(command: FormEditorCommand, target: Element | null = document.activeElement): Promise<boolean> {
	let handled = false;

	await act(async () => {
		handled = runFormEditorCommand(command, target);
	});

	return handled;
}

/**
 * Open a ⋮ menu of the form editor by its button and choose an item of it.
 * @param button The ⋮ button.
 * @param item The name of the item.
 */
export async function chooseMenuItem(button: HTMLElement, item: string): Promise<void> {
	await act(async () => {
		fireEvent.click(button);
	});

	await _chooseOpenMenuItem(item);
}

/**
 * Open the context menu of an element of the form editor by a right-click on it and choose an
 * item of it.
 * @param target The element right-clicked.
 * @param item The name of the item.
 */
export async function chooseContextMenuItem(target: HTMLElement, item: string): Promise<void> {
	await act(async () => {
		fireEvent.contextMenu(target);
	});

	await _chooseOpenMenuItem(item);
}

/**
 * Expect a menu to stand under the element it opens from, ending where that element ends.
 * @param menu The menu.
 * @param anchor The element the menu opens from, such as its button.
 * @param tolerance How far an edge may be off, in CSS pixels.
 */
export function expectMenuUnder(menu: Element, anchor: Element, tolerance = 1): void {
	const menuBox = menu.getBoundingClientRect();
	const anchorBox = anchor.getBoundingClientRect();

	expect(Math.abs(menuBox.top - anchorBox.bottom)).toBeLessThanOrEqual(tolerance);
	expect(Math.abs(menuBox.right - anchorBox.right)).toBeLessThanOrEqual(tolerance);
}

/**
 * A colour as the browser computes it, so that it compares with a computed style.
 * @param color The colour, in any CSS notation, such as a `color-mix()` of theme colours.
 * @returns The computed colour.
 */
export function computedColorOf(color: string): string {
	const probe = document.createElement('span');

	probe.style.color = color;
	document.body.appendChild(probe);

	const computed = getComputedStyle(probe).color;

	probe.remove();

	return computed;
}

/**
 * Choose an item of the menu that is open.
 * @param item The name of the item.
 */
async function _chooseOpenMenuItem(item: string): Promise<void> {
	const menu = document.querySelector<HTMLElement>('.form-menu');

	if (!menu) {
		throw new Error('No menu opened.');
	}

	await act(async () => {
		// jsdom shows no popover, so the item is found among the hidden elements; an item of a choice,
		// as a language, is a radio item.
		fireEvent.click(within(menu).queryByRole('menuitem', { name: item, hidden: true }) ?? within(menu).getByRole('menuitemradio', { name: item, hidden: true }));
	});
}
