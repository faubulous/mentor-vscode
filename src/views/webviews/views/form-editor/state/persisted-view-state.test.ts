import { describe, expect, it } from 'vitest';
import { PersistedViewState } from './persisted-view-state';

describe('PersistedViewState', () => {
	it('starts from the initial state when nothing was stored', () => {
		expect(PersistedViewState.read(undefined)).toBe(PersistedViewState.INITIAL);
		expect(PersistedViewState.read('nonsense')).toBe(PersistedViewState.INITIAL);
	});

	it('repairs a state that lacks fields or holds them in another form', () => {
		expect(PersistedViewState.read({ font: 'mono' })).toEqual(new PersistedViewState());
		expect(PersistedViewState.read({ openCards: ['http://example.org/a', 3] }).openCards).toEqual([]);
		expect(PersistedViewState.read({ openCards: [], hideExternalDeclarations: 'yes' }).hideExternalDeclarations).toBeUndefined();
	});

	it('reads a state stored by an earlier version, ignoring what it no longer keeps', () => {
		expect(PersistedViewState.read({ version: 1, openCards: ['x'], mode: 'edit' })).toEqual(new PersistedViewState(['x']));
	});

	it('drops the open cards stored by resource identifier, which name no card any more', () => {
		expect(PersistedViewState.read({ openIds: ['i:http://example.org/a'], documentUri: 'u' })).toEqual(new PersistedViewState([], 'u'));
	});

	it('keeps the view the tabs show where it is not the content, and reads a view it does not know as the content', () => {
		expect(PersistedViewState.INITIAL.with({ view: 'settings' }).view).toBe('settings');
		expect(PersistedViewState.read({ view: 'settings' }).view).toBe('settings');
		expect(PersistedViewState.read({ view: 'content' }).view).toBeUndefined();
		expect(PersistedViewState.read({ view: 'namespaces' }).view).toBeUndefined();
	});

	it('keeps the section the document settings show where it is not the metadata, and reads a section it does not know as the metadata', () => {
		expect(PersistedViewState.INITIAL.with({ section: 'namespaces' }).section).toBe('namespaces');
		expect(PersistedViewState.read({ section: 'namespaces' }).section).toBe('namespaces');
		expect(PersistedViewState.read({ section: 'metadata' }).section).toBeUndefined();
		expect(PersistedViewState.read({ section: 'prefixes' }).section).toBeUndefined();
	});

	it('round trips through the stored form', () => {
		const state = new PersistedViewState(['x'], 'u', true);

		expect(state.toJSON()).toEqual({ documentUri: 'u', openCards: ['x'], hideExternalDeclarations: true, allLanguages: undefined });
		expect(PersistedViewState.read(JSON.parse(JSON.stringify(state)))).toEqual(state);
	});

	it('reads and changes whether the values of every language are shown', () => {
		const state = PersistedViewState.read({ openCards: [], allLanguages: true });

		expect(state.allLanguages).toBe(true);
		expect(PersistedViewState.read({ allLanguages: 'yes' }).allLanguages).toBeUndefined();
		expect(state.with({ allLanguages: undefined }).allLanguages).toBeUndefined();
		expect(PersistedViewState.read(JSON.parse(JSON.stringify(state)))).toEqual(state);
	});

	it('reads and changes whether the inferred statements are hidden', () => {
		const state = PersistedViewState.read({ openCards: [], hideInferred: true });

		expect(state.hideInferred).toBe(true);
		expect(PersistedViewState.INITIAL.hideInferred).toBeUndefined();
		expect(PersistedViewState.read({ hideInferred: 'yes' }).hideInferred).toBeUndefined();
		expect(state.with({ hideInferred: undefined }).hideInferred).toBeUndefined();
		expect(state.with({ allLanguages: true }).hideInferred).toBe(true);
		expect(PersistedViewState.read(JSON.parse(JSON.stringify(state)))).toEqual(state);
	});

	it('reads and changes whether the collapsed cards show one line each', () => {
		const state = PersistedViewState.read({ openCards: [], oneLine: true });

		expect(state.oneLine).toBe(true);
		expect(PersistedViewState.INITIAL.oneLine).toBeUndefined();
		expect(PersistedViewState.read({ oneLine: 'yes' }).oneLine).toBeUndefined();
		expect(state.with({ oneLine: undefined }).oneLine).toBeUndefined();
		expect(state.with({ hideInferred: true }).oneLine).toBe(true);
		expect(PersistedViewState.read(JSON.parse(JSON.stringify(state)))).toEqual(state);
	});

	it('changes only the fields named', () => {
		const state = new PersistedViewState(['x'], 'u', true);

		expect(state.with({ openCards: ['y'] })).toEqual(new PersistedViewState(['y'], 'u', true));
		expect(state.with({ hideExternalDeclarations: undefined })).toEqual(new PersistedViewState(['x'], 'u'));
	});
});
