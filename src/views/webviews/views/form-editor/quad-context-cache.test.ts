import { describe, expect, it, vi } from 'vitest';
import { IToken, QuadContext } from '@faubulous/mentor-rdf-parsers';
import { TurtleDocument } from '@src/languages/turtle/turtle-document';
import { QuadContextCache } from './quad-context-cache';

/**
 * A document context whose tokens can be replaced, reading one quad context per read.
 */
function createContext() {
	const context = {
		tokens: [] as IToken[],
		getQuadContexts: vi.fn((): QuadContext[] => [{} as QuadContext])
	};

	return { context, document: context as unknown as TurtleDocument };
}

describe('QuadContextCache', () => {
	it('reads the quad contexts of a parse once', () => {
		const { context, document } = createContext();
		const cache = new QuadContextCache();
		const first = cache.get(document);

		expect(cache.get(document)).toBe(first);
		expect(context.getQuadContexts).toHaveBeenCalledOnce();
	});

	it('reads them again once the tokens are replaced', () => {
		const { context, document } = createContext();
		const cache = new QuadContextCache();
		const first = cache.get(document);

		context.tokens = [];

		expect(cache.get(document)).not.toBe(first);
		expect(context.getQuadContexts).toHaveBeenCalledTimes(2);
	});

	it('serves the quad contexts adopted for tokens once the document holds them, and reads them again for others', () => {
		const { context, document } = createContext();
		const cache = new QuadContextCache();
		const tokens: IToken[] = [];
		const adopted = [{} as QuadContext];

		cache.adopt(tokens, adopted);
		context.tokens = tokens;

		expect(cache.get(document)).toBe(adopted);
		expect(context.getQuadContexts).not.toHaveBeenCalled();

		context.tokens = [];

		expect(cache.get(document)).not.toBe(adopted);
		expect(context.getQuadContexts).toHaveBeenCalledOnce();
	});
});
