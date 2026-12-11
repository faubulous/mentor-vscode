import { describe, expect, it } from 'vitest';
import { FormEditorCommandShortcuts } from '../form-editor-shortcuts';
import { KeyLabels } from './key-labels';
import { getStatusLineHints } from './status-line-hints';

describe('getStatusLineHints', () => {
	it('lists the hints of a predicate most important first, with the keys of their commands', () => {
		expect(getStatusLineHints('predicate', KeyLabels.DEFAULT)).toEqual([
			{ keys: FormEditorCommandShortcuts.focusNextCell.label, text: 'Value' },
			{ keys: FormEditorCommandShortcuts.openMenu.label, text: 'Menu' },
			{ keys: FormEditorCommandShortcuts.insertBelow.label, text: 'Row below' },
			{ keys: 'Shift+↑↓', text: 'Move row' }
		]);
	});

	it('writes the keys of two commands that differ only in their last key once, with both keys', () => {
		expect(getStatusLineHints('cardChevron', KeyLabels.DEFAULT).map(hint => hint.keys)).toEqual(['Enter', 'Shift+F10', 'Ctrl+Alt+↑↓', 'Ctrl+Enter', 'Shift+↑↓']);
		expect(getStatusLineHints('nestedCardChevron', KeyLabels.DEFAULT).map(hint => hint.keys)).toContain('Ctrl+Shift+↑↓');
	});

	it('tells how to switch the view and go into it on a tab, the section on the list of the sections, and how to walk the namespaces', () => {
		expect(getStatusLineHints('viewTab', KeyLabels.DEFAULT)).toEqual([{ keys: '←→', text: 'Switch view' }, { keys: 'Ctrl+↓', text: 'Enter view' }]);
		expect(getStatusLineHints('sectionList', KeyLabels.DEFAULT)).toEqual([{ keys: '↑↓', text: 'Switch section' }, { keys: 'Ctrl+→', text: 'Enter section' }]);
		expect(getStatusLineHints('namespace', KeyLabels.DEFAULT).map(hint => hint.text)).toEqual(['Next row', 'Next cell']);
	});

	it('gives words alone where there is no key to press, and no hints for what has none', () => {
		expect(getStatusLineHints('addProperty', KeyLabels.DEFAULT)[0]).toEqual({ text: 'Type to add a property' });
		expect(getStatusLineHints('none', KeyLabels.DEFAULT)).toEqual([{ keys: 'Tab', text: 'Focus the view' }]);
		expect(getStatusLineHints(undefined, KeyLabels.DEFAULT)).toEqual([]);
	});

	it('shows the keys the user bound the commands to, leaves out a command bound to no key, and writes two keys that differ in more than their arrow one after the other', () => {
		const keys = new KeyLabels({ openMenu: 'ctrl+m', moveUp: 'alt+k', moveDown: 'alt+j', focusNextCell: null }, false);

		expect(getStatusLineHints('predicate', keys)).toEqual([
			{ keys: 'Ctrl+M', text: 'Menu' },
			{ keys: FormEditorCommandShortcuts.insertBelow.label, text: 'Row below' },
			{ keys: 'Alt+K / Alt+J', text: 'Move row' }
		]);
	});
});
