import { BlankNode, NamedNode } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf';
import { ResourceCardData } from './resource-card-data';
import { getAssertedCardBody } from './inferred-statements';
import { getTermLabel } from './term-labels';

/**
 * What decides how a tooltip links the resources of a card.
 */
export interface ResourceTooltipOptions {
	/**
	 * The target of a link to a resource, which goes to its definition; no links when absent.
	 * @param resource The resource.
	 * @returns The target, or `undefined` for no link.
	 */
	linkOf?: (resource: NamedNode | BlankNode) => string | undefined;
}

/**
 * The characters Markdown gives a meaning, which text of the store is written with a backslash.
 */
const MARKDOWN_CHARACTERS = /[\\`*_{}[\]()#+\-.!|<>~]/g;

/**
 * Renders the compact card of a resource as Markdown, for the tooltips of the definition tree and
 * the hovers of the text editor, which VS Code renders natively and which therefore cannot show
 * the card of the form editor itself. It shows what that card shows, laid out as the larger card:
 * the labels of the types and the usage count in a line ruled off above the label, the description,
 * and below a rule the IRI. The types and the IRI link to their definitions where the options give
 * links. It shows the types asserted only, not those the reasoner inferred. Everything taken from
 * the store is escaped; the Markdown has no HTML and no icons.
 */
export class ResourceTooltipMarkdown {
	/**
	 * Create the renderer.
	 * @param _options What decides how the tooltip links resources.
	 */
	constructor(private readonly _options: ResourceTooltipOptions) { }

	/**
	 * Render the compact card of a resource.
	 * @param card The card.
	 * @returns The Markdown.
	 */
	render(card: ResourceCardData): string {
		const asserted = { ...card, cardBody: getAssertedCardBody(card.cardBody) };
		const description = card.cardHeader.description ? _escape(card.cardHeader.description) : undefined;

		return _joinBlocks([this._titleOf(asserted), description, '---', this._identifierOf(card.cardHeader.subject)]);
	}

	/**
	 * Render the tooltip of a resource the store states nothing about: its label and its identifier.
	 * @param resource The resource.
	 * @param label The label of the resource.
	 * @returns The Markdown.
	 */
	renderUnknown(resource: NamedNode | BlankNode, label: string): string {
		return _joinBlocks([`**${_escape(label)}**`, '---', this._identifierOf(resource)]);
	}

	/**
	 * The title of the card, as the title bar and the header of the larger card show it: the types
	 * and the usage count in a line in italics, a rule as the line under the title bar, and under it
	 * the label in bold. The types are those the statements of the card assert, so that each links to
	 * its definition, else the labels of the header.
	 * @param card The card.
	 * @returns The Markdown.
	 */
	private _titleOf(card: ResourceCardData): string {
		const header = card.cardHeader;
		const asserted = card.cardBody.predicates.find(property => property.predicate.term.value === RDF.type)?.values.filter(value => value.term.termType !== 'Literal') ?? [];
		const types = asserted.length > 0
			? _uniqueBy(asserted, value => getTermLabel(value)).map(value => this._link(getTermLabel(value), value.term as NamedNode | BlankNode))
			: Array.from(new Set(header.types?.map(type => type.label) ?? (header.typeLabel ? [header.typeLabel] : []))).map(_escape);
		const usages = header.usageCount === undefined ? [] : [`${header.usageCount} ${header.usageCount === 1 ? 'usage' : 'usages'}`];
		const bar = [...(types.length > 0 ? [types.join(', ')] : []), ...usages].join(' · ');
		const label = `**${_escape(header.label)}**`;

		return bar ? _joinBlocks([`_${bar}_`, '---', label]) : label;
	}

	/**
	 * The footer of the card: the identifier of the resource, linked to its definition where the
	 * options give links, else as code.
	 * @param resource The resource.
	 * @returns The Markdown.
	 */
	private _identifierOf(resource: NamedNode | BlankNode): string {
		const identifier = resource.termType === 'BlankNode' ? `_:${resource.value}` : resource.value;

		return this._options.linkOf?.(resource) ? this._link(identifier, resource) : _codeSpan(identifier);
	}

	/**
	 * A text linked to the definition of a resource where the options give links, else the text.
	 * @param text The text, not escaped.
	 * @param resource The resource.
	 * @returns The Markdown.
	 */
	private _link(text: string, resource: NamedNode | BlankNode): string {
		const target = this._options.linkOf?.(resource);

		return target ? `[${_escape(text)}](${target})` : _escape(text);
	}
}

/**
 * The items of a list, each key once, in order.
 * @param items The items.
 * @param keyOf The key of an item.
 * @returns The items.
 */
function _uniqueBy<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
	const seen = new Set<string>();

	return items.filter(item => {
		const key = keyOf(item);

		if (seen.has(key)) {
			return false;
		}

		seen.add(key);

		return true;
	});
}

/**
 * Join the blocks of a Markdown text, separated by blank lines, leaving out the empty ones.
 * @param blocks The blocks.
 * @returns The text.
 */
function _joinBlocks(blocks: readonly (string | undefined)[]): string {
	return blocks.filter(block => block).join('\n\n');
}

/**
 * Escape the characters Markdown gives a meaning in text taken from the store.
 * @param text The text.
 * @returns The escaped text.
 */
function _escape(text: string): string {
	return text.replace(MARKDOWN_CHARACTERS, character => `\\${character}`);
}

/**
 * Write a text as inline code, fenced with more backticks than it contains in a row.
 * @param text The text.
 * @returns The code span.
 */
function _codeSpan(text: string): string {
	const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map(run => run.length));
	const fence = '`'.repeat(longest + 1);
	const padding = text.startsWith('`') || text.endsWith('`') ? ' ' : '';

	return `${fence}${padding}${text}${padding}${fence}`;
}
