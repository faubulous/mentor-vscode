import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

vi.mock('@faubulous/mentor-rdf-serializers', () => ({
	TurtleFormatter: class TurtleFormatterMock {
		formatFromText(text: string) { return { output: text }; }
	},
}));

vi.mock('@faubulous/mentor-rdf-parsers', async () => {
	const actual = await vi.importActual<any>('@faubulous/mentor-rdf-parsers');
	return {
		...actual,
		RdfToken: {
			...actual.RdfToken,
			PREFIX: { name: 'PREFIX' },
			TTL_PREFIX: { name: 'TTL_PREFIX' },
		},
	};
});

const mockSubscriptions: any[] = [];

vi.mock('tsyringe', () => ({
	container: {
		resolve: vi.fn((token: string) => {
			if (token === ServiceToken.ExtensionContext) return { subscriptions: mockSubscriptions };
			if (token === ServiceToken.DocumentContextService) return { onDidChangeDocumentContext: vi.fn() };
			if (token === ServiceToken.ShapeTargetService) return { onDidChangeTargets: vi.fn() };
			return {};
		}),
	},
	injectable: () => (t: any) => t,
	inject: () => () => {},
	singleton: () => (t: any) => t,
}));

import * as vscode from 'vscode';
import { TurtleTokenProvider } from '@src/languages/turtle/turtle-token-provider';
import { ServiceToken } from '@src/services/tokens';

beforeEach(() => {
	mockSubscriptions.length = 0;
	vi.clearAllMocks();
});

describe('TurtleTokenProvider', () => {
	it('constructs without throwing', () => {
		expect(() => new TurtleTokenProvider()).not.toThrow();
	});

	it('pushes disposables to extension context subscriptions', () => {
		new TurtleTokenProvider();
		expect(mockSubscriptions.length).toBeGreaterThanOrEqual(1);
	});

	it('getLanguages returns expected language list', () => {
		const provider = new TurtleTokenProvider();
		const languages = (provider as any).getLanguages();
		expect(languages).toEqual(['ntriples', 'nquads', 'turtle', 'n3', 'trig']);
	});

	it('registerForLanguage returns an array of disposables', () => {
		const provider = new TurtleTokenProvider();
		const disposables = (provider as any).registerForLanguage('turtle');
		expect(Array.isArray(disposables)).toBe(true);
		expect(disposables.length).toBeGreaterThan(0);
	});

	it('registers providers for each language returned by getLanguages', () => {
		const spy = vi.spyOn(vscode.languages, 'registerRenameProvider');
		new TurtleTokenProvider();
		// One rename provider registration per language (ntriples, nquads, turtle, n3, trig)
		expect(spy).toHaveBeenCalledTimes(5);
	});

	it('inline completion provider onComplete callback returns formatted IRI string', () => {
		const inlineSpy = vi.spyOn(vscode.languages, 'registerInlineCompletionItemProvider');
		new TurtleTokenProvider();
		// The turtle token provider registers a TurtlePrefixCompletionProvider with onComplete = (uri) => ` <${uri}> .`
		// Pick any call (all use the same prefixCompletionProvider instance)
		const call = inlineSpy.mock.calls[0];
		expect(call).toBeDefined();
		const provider = call![1] as any;
		// Invoke the onComplete callback to cover the anonymous arrow function
		const result = provider.onComplete('http://example.org/');
		expect(result).toBe(' <http://example.org/> .');
	});
});
