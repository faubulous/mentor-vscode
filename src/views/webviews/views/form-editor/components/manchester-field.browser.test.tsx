import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from '@testing-library/react';
import { OWL } from '@faubulous/mentor-rdf';
import { ClassExpressionTextRead } from '@src/services/editing/class-expression-text-reader';
import { createEditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { EXAMPLE_NAMESPACE, createIriView, createTestCardBody, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { createTermSearchStub } from '@src/utilities/mocks/term-search-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ManchesterTokenData, PredicateData, TermData } from '../form-editor-model';
import { ClassExpressionRequest } from '../services/class-expression-service.interface';
import { EditingController } from '../state/editing-controller';
import { FormEditorContext } from '../state/form-editor-context';
import { getEditableText } from './manchester-editable';
import { StatementList } from './statement-list';

/**
 * The IRIs the names of the texts of the tests stand for.
 */
const NAMES: Record<string, string> = { Thing: OWL.Thing, Food: `${EXAMPLE_NAMESPACE}Food` };

/**
 * The tokens of a text in which the words of {@link NAMES} name their resources.
 * @param text The text.
 * @returns The tokens.
 */
function tokensOf(text: string): ManchesterTokenData[] {
	return Array.from(text.matchAll(/\w+/g)).flatMap((match): ManchesterTokenData[] => {
		const range = { start: match.index!, end: match.index! + match[0].length };
		const iri = NAMES[match[0]];

		if (iri) {
			return [{ range, kind: 'entity', iri, label: match[0], iconName: 'mentor-rdf-class' }];
		}

		return match[0] === 'and' || match[0] === 'or' ? [{ range, kind: 'keyword' }] : [];
	});
}

/**
 * Render a subclass statement of a blank node written `Thing and Food`, edited, whose typed text
 * the host reads by {@link tokensOf}.
 * @returns The text of its class expression.
 */
function renderRow(): HTMLElement {
	const node = RdfDataFactory.blankNode('mixed');
	const value: TermData = { term: node, editable: true, nested: { term: node, propertyCount: 2 }, manchester: { text: 'Thing and Food', tokens: tokensOf('Thing and Food') } };
	const property: PredicateData = { predicate: createIriView('rdfs:subClassOf'), values: [value], range: { type: 'resource', source: 'range', classExpression: 'class' } };
	const cardBody = withAnchors(createTestCardBody([property]));
	const classExpressions = { read: async (request: ClassExpressionRequest): Promise<ClassExpressionTextRead> => ({ tokens: tokensOf(request.text), problems: [] }) };

	render(
		<div className="form-editor">
			<FormEditorContext.Provider value={{ readOnly: false, editing: new EditingController(createEditingHostStub()), classExpressions, termSearch: createTermSearchStub({}), namespaces: [], languageTags: {}, labelPredicates: [] }}>
				<div style={{ width: 800 }}>
					<StatementList cardBody={cardBody} stale={false} dataService={createResourceDataServiceStub([cardBody])} depth={0} visited={[cardBody.subject]} />
				</div>
			</FormEditorContext.Provider>
		</div>
	);

	return document.querySelector<HTMLElement>('.manchester-input')!;
}

/**
 * The labels of the pills of a field.
 * @param field The field.
 * @returns The labels, in order.
 */
function pillsOf(field: HTMLElement): string[] {
	return Array.from(field.querySelectorAll('.manchester-pill')).map(pill => pill.textContent ?? '');
}

describe('ManchesterField, in a browser', () => {
	it('shows the names as pills on the line of the text', () => {
		const field = renderRow();
		const [first] = Array.from(field.querySelectorAll<HTMLElement>('.manchester-pill'));
		const keyword = field.querySelector<HTMLElement>('.manchester-keyword')!;

		expect(pillsOf(field)).toEqual(['Thing', 'Food']);
		expect(Math.abs(first.getBoundingClientRect().bottom - keyword.getBoundingClientRect().bottom)).toBeLessThanOrEqual(4);
	});

	it('removes a pill whole with Backspace', async () => {
		const field = renderRow();

		await userEvent.click(field);
		await userEvent.keyboard('{End}{Backspace}');

		await expect.poll(() => getEditableText(field)).toBe('Thing and ');
		expect(pillsOf(field)).toEqual(['Thing']);
	});

	it('sets a name typed right after a pill apart from it and keeps it as text while it is typed', async () => {
		const field = renderRow();

		await userEvent.click(field);
		await userEvent.keyboard('{End} or Thing');

		await expect.poll(() => getEditableText(field)).toBe('Thing and Food or Thing');
		await new Promise(resolve => setTimeout(resolve, 200));
		expect(pillsOf(field)).toEqual(['Thing', 'Food']);

		await userEvent.keyboard(' ');

		await expect.poll(() => pillsOf(field)).toEqual(['Thing', 'Food', 'Thing']);
	});

	it('steps the caret over a pill with the arrows', async () => {
		const field = renderRow();

		await userEvent.click(field);
		await userEvent.keyboard('{End}{ArrowLeft}x');

		await expect.poll(() => getEditableText(field)).toBe('Thing and x Food');
	});
});
