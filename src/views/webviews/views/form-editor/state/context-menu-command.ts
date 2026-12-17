/**
 * The commands of the context menus of the form, in the order every menu shows them: navigation,
 * folding, insert and move, the clipboard, then Remove. A menu offers those its target can do.
 */
export const CONTEXT_MENU_COMMANDS = [
	'revealInEditor',
	'openInBrowser',
	'goToDefinition',
	'toggle',
	'expandAll',
	'collapseAll',
	'insertAbove',
	'insertBelow',
	'insertResource',
	'insertBlankNode',
	'insertComment',
	'moveUp',
	'moveDown',
	'cut',
	'copy',
	'paste',
	'copyIri',
	'remove'
] as const;

/**
 * A command of the context menus of the form.
 */
export type ContextMenuCommand = (typeof CONTEXT_MENU_COMMANDS)[number];
