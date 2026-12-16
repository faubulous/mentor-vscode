import { describe, expect, it } from 'vitest';
import { TermMarks } from './term-marks';

describe('TermMarks', () => {
	describe('getMarks', () => {
		it('marks a required term with its cardinality and its usage, in that order', () => {
			expect(TermMarks.getMarks({ relevance: 'required', cardinality: { min: 1, max: 1 }, usageCount: 12 })).toEqual(['required', '1..1', '12×']);
		});

		it('marks a term at its maximum in place of required', () => {
			expect(TermMarks.getMarks({ relevance: 'general', atMaximum: true, cardinality: { max: 1 } })).toEqual(['max reached', '0..1']);
		});

		it('marks a used term by its usage only', () => {
			expect(TermMarks.getMarks({ relevance: 'used', usageCount: 3 })).toEqual(['3×']);
		});

		it('gives no marks where nothing is told', () => {
			expect(TermMarks.getMarks({})).toEqual([]);
			expect(TermMarks.getMarks({ relevance: 'expected', usageCount: 0 })).toEqual([]);
		});
	});

	describe('formatCardinality', () => {
		it('writes an open bound as 0 below and * above', () => {
			expect(TermMarks.formatCardinality({ min: 1 })).toBe('1..*');
			expect(TermMarks.formatCardinality({ max: 2 })).toBe('0..2');
		});
	});
});
