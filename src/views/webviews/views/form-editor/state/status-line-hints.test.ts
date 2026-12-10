import { describe, expect, it } from 'vitest';
import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { getStatusLineHints } from './status-line-hints';

describe('getStatusLineHints', () => {
	it('lists the hints of a predicate most important first, with the keys of their commands', () => {
		expect(getStatusLineHints('predicate')).toEqual([
			{ keys: FormEditorCommandShortcuts.focusNextCell.label, text: 'Value' },
			{ keys: FormEditorCommandShortcuts.openMenu.label, text: 'Menu' },
			{ keys: FormEditorCommandShortcuts.insertPropertyBelow.label, text: 'Row below' },
			{ keys: 'Shift+↑↓', text: 'Move row' }
		]);
	});

	it('writes the keys of two commands that differ only in their last key once, with both keys', () => {
		expect(getStatusLineHints('cardChevron').map(hint => hint.keys)).toEqual(['Enter', 'Shift+F10', 'Ctrl+Alt+↑↓', 'Shift+↑↓']);
		expect(getStatusLineHints('nestedCardChevron').map(hint => hint.keys)).toContain('Ctrl+Shift+↑↓');
	});

	it('gives words alone where there is no key to press, and no hints for what has none', () => {
		expect(getStatusLineHints('addProperty')[0]).toEqual({ text: 'Type to add a property' });
		expect(getStatusLineHints('none')).toEqual([{ keys: 'Tab', text: 'Focus the view' }]);
		expect(getStatusLineHints(undefined)).toEqual([]);
	});
});
