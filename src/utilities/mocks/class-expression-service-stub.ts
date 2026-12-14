import type { ManchesterCompletion } from '@faubulous/mentor-rdf-parsers';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ClassExpressionTextRead } from '@src/services/editing/class-expression-text-reader';
import { StatementValue } from '@src/services/editing/statement-value';
import { ManchesterExpressionData, ManchesterTokenData, ResourceCardBodyData } from '@src/views/webviews/views/form-editor/form-editor-model';
import { ClassExpressionRequest, IClassExpressionService } from '@src/views/webviews/views/form-editor/services/class-expression-service.interface';
import { TEST_NAMESPACES } from './statement-fixtures';

/**
 * A name of a text of values, as the stub reads it.
 */
interface ReadName {
	/**
	 * The IRI the name stands for, where it stands for one.
	 */
	iri?: string;

	/**
	 * Why the name stands for no resource, where it does not.
	 */
	problem?: string;
}

/**
 * Reads the text of the values of a row as the host does for rows of names only, without a
 * document: the names separated by commas, each a prefixed name of the test namespaces, an IRI in
 * angle brackets, or a label it is given, a name the request tells the resource of standing for
 * that; at the caret it expects a name. It records the requests it answers.
 */
export class ClassExpressionServiceStub implements IClassExpressionService {
	/**
	 * The requests answered, in order.
	 */
	readonly requests: ClassExpressionRequest[] = [];

	/**
	 * Make the stub.
	 * @param labels The IRIs of the resources named by their labels, by label.
	 * @param anchors Where the document writes each resource as a value, by IRI.
	 * @param namespaces The IRIs of the namespaces, by prefix.
	 */
	constructor(private readonly _labels: Readonly<Record<string, string>> = {}, private readonly _anchors: Readonly<Record<string, readonly number[]>> = {}, private readonly _namespaces: Readonly<Record<string, string>> = TEST_NAMESPACES) {}

	/**
	 * Make a stub that knows the resources among the values of statements by their labels and where
	 * they are written, as the host knows those of the document.
	 * @param cardBodies The statements.
	 * @returns The stub.
	 */
	static of(...cardBodies: ResourceCardBodyData[]): ClassExpressionServiceStub {
		const labels: Record<string, string> = {};
		const anchors: Record<string, number[]> = {};

		for (const view of cardBodies.flatMap(cardBody => cardBody.predicates.flatMap(property => property.values))) {
			if (view.term.termType !== 'NamedNode') {
				continue;
			}

			if (view.label) {
				labels[view.label] = view.term.value;
			}

			if (view.anchor !== undefined) {
				anchors[view.term.value] = [...(anchors[view.term.value] ?? []), view.anchor];
			}
		}

		return new ClassExpressionServiceStub(labels, anchors);
	}

	/**
	 * Read a text of values.
	 * @param request The request.
	 * @returns What the text reads as.
	 */
	async read(request: ClassExpressionRequest): Promise<ClassExpressionTextRead> {
		const tokens: ManchesterTokenData[] = [];
		const problems: ClassExpressionTextRead['problems'] = [];
		const values: StatementValue[] = [];
		const expressions: ManchesterExpressionData[] = [];
		let start = 0;

		this.requests.push(request);

		for (const part of request.text.split(',')) {
			const name = part.trim();
			const nameStart = start + part.indexOf(name);
			const range = { start: nameStart, end: nameStart + name.length };
			const read = this._nameOf(name, request.names ?? {});

			if (name !== '') {
				tokens.push({ kind: read.iri ? 'entity' : 'unknown', range, iri: read.iri });
			}

			if (read.iri) {
				values.push(this._valueOf(read.iri, request.anchors ?? []));
				expressions.push({ text: name, tokens: [{ kind: 'entity', range: { start: 0, end: name.length }, iri: read.iri }] });
			} else {
				problems.push({ message: read.problem ?? 'Unknown name', range });
			}

			start += part.length;

			if (start < request.text.length) {
				tokens.push({ kind: 'punctuation', range: { start, end: start + 1 } });
				start += 1;
			}
		}

		const completion = request.caret !== undefined ? _completionAt(request.text, request.caret) : undefined;

		return problems.length > 0 ? { tokens, problems, completion } : { values, expressions, tokens, problems, completion };
	}

	/**
	 * The value a name read stands for: the value of the row the document writes, where the row
	 * shows it, else a new term.
	 * @param iri The IRI the name stands for.
	 * @param anchors The anchors of the values of the row.
	 * @returns The value.
	 */
	private _valueOf(iri: string, anchors: readonly number[]): StatementValue {
		const anchor = this._anchors[iri]?.find(candidate => anchors.includes(candidate));

		return anchor !== undefined ? { kind: 'existing', anchor } : { kind: 'term', term: RdfDataFactory.namedNode(iri) };
	}

	/**
	 * Read one name.
	 * @param name The name.
	 * @param bound The IRI each name the text was shown or inserted with stands for, by name.
	 * @returns The IRI it stands for, or why it stands for none.
	 */
	private _nameOf(name: string, bound: Readonly<Record<string, string>>): ReadName {
		if (name === '') {
			return { problem: 'Expected a name' };
		}

		if (Object.prototype.hasOwnProperty.call(bound, name)) {
			return { iri: bound[name] };
		}

		if (name.startsWith('<') && name.endsWith('>')) {
			return { iri: name.slice(1, -1) };
		}

		if (this._labels[name]) {
			return { iri: this._labels[name] };
		}

		const separator = name.indexOf(':');

		if (separator < 0) {
			return { problem: 'Unknown name' };
		}

		const prefix = name.slice(0, separator);
		const namespace = this._namespaces[prefix];

		return namespace ? { iri: namespace + name.slice(separator + 1) } : { problem: `'${prefix}' is not declared` };
	}
}

/**
 * What may be written at the caret of a text of names: a name, in place of the word typed before
 * the caret.
 * @param text The text.
 * @param caret Where the caret stands.
 * @returns The completion.
 */
function _completionAt(text: string, caret: number): ManchesterCompletion {
	const before = text.slice(0, caret);
	const start = before.length - (before.split(',').pop() ?? '').trimStart().length;

	return { range: { start, end: caret }, expects: ['individual', 'class'], keywords: [] };
}
