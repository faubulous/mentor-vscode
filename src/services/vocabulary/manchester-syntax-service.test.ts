import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => import('@src/utilities/mocks/vscode'));

import { createManchesterFixture } from '@src/utilities/mocks/manchester-fixtures';

describe('ManchesterSyntaxService', () => {
	it('gives the names of the tokens of an expression the labels and glyphs of their resources', () => {
		const fixture = createManchesterFixture();
		const read = fixture.service.read("Pizza and ('has topping' some Cheese)", 'class', fixture.context);
		const names = read.tokens.filter(token => token.kind === 'entity');

		expect(names.map(token => token.label)).toEqual(['Pizza', 'has topping', 'Cheese']);
		expect(names.every(token => token.iconName !== undefined)).toBe(true);
	});
});
