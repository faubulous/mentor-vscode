import { Store } from '@faubulous/mentor-rdf';
import { ClassExpressionReadResult, ManchesterClassExpressionReader, ManchesterSyntaxToken, TextRange } from '@faubulous/mentor-rdf-parsers';
import { ManchesterClassExpressionSerializer, StatementLookup } from '@faubulous/mentor-rdf-serializers';
import { Quad_Object } from '@rdfjs/types';
import { IDocumentContext } from '@src/services/document/document-context.interface';
import { ManchesterExpressionData, ManchesterTokenData } from '@src/services/resource/resource-card-data';
import { unquoteLabels } from './manchester-label-quoting';
import { ManchesterNames } from './manchester-names';
import { ClassExpressionKind } from './predicate-range';
import { StoreIconResolver } from './store-icon-resolver';
import { TermCatalogueService } from './term-catalogue-service';

/**
 * The names of a document, with what they were read at.
 */
interface CachedNames {
	key: string;
	context: IDocumentContext;
	names: ManchesterNames;
}

/**
 * Writes class expressions and data ranges in the Manchester syntax as the form editor shows them,
 * entities by their labels, and reads what is typed back into RDF statements. The names of a
 * document are read once per version of the store, its prefixes and its language.
 */
export class ManchesterSyntaxService {
	private readonly _reader = new ManchesterClassExpressionReader();

	private _names?: CachedNames;

	/**
	 * Create the service.
	 * @param _store The store.
	 * @param _catalogue The terms of the workspace, whose labels name them.
	 * @param _icons Gives the glyphs of the resources the names stand for, where registered.
	 */
	constructor(private readonly _store: Store, private readonly _catalogue: TermCatalogueService, private readonly _icons?: StoreIconResolver) { }

	/**
	 * Write an expression, entities by their names in the document.
	 * @param term The term of the expression.
	 * @param statementsOf Looks up the statements about a blank node.
	 * @param kind Whether a class expression or a data range is written.
	 * @param context The document.
	 * @returns The text and its tokens, or `undefined` where the term is no well-formed expression.
	 */
	write(term: Quad_Object, statementsOf: StatementLookup, kind: ClassExpressionKind, context: IDocumentContext): ManchesterExpressionData | undefined {
		const names = this.namesOf(context);
		const serializer = new ManchesterClassExpressionSerializer({ nameOf: iri => names.nameOf(iri) });
		const written = serializer.serialize(term, statementsOf, kind);

		if (!written) {
			return undefined;
		}

		const shown = unquoteLabels(written.text, written.tokens);

		return { text: shown.text, tokens: this.describeTokens(shown.tokens, context) };
	}

	/**
	 * Write the name of a resource as a value of a row of resources shows it: its label without
	 * quotes where it names nothing else, else its prefixed name, else its IRI.
	 * @param iri The IRI of the resource.
	 * @param context The document.
	 * @returns The name and its token.
	 */
	writeName(iri: string, context: IDocumentContext): ManchesterExpressionData {
		return this._shownName(this.namesOf(context).nameOf(iri), iri, context);
	}

	/**
	 * Write the names of the resources among the values of a row as its text shows them, which
	 * tells the form editor the resource each name stands for: each by its label without quotes,
	 * even where the label names other resources of the workspace too, but by its name as
	 * {@link writeName} writes it where another value of the row has the same label.
	 * @param iris The IRIs of the resources.
	 * @param context The document.
	 * @returns The name and its token of each resource, in order.
	 */
	writeNames(iris: readonly string[], context: IDocumentContext): ManchesterExpressionData[] {
		const names = this.namesOf(context);
		const labelNames = iris.map(iri => names.labelNameOf(iri));
		const resourcesByName = new Map<string, Set<string>>();

		labelNames.forEach((name, index) => resourcesByName.set(name, (resourcesByName.get(name) ?? new Set()).add(iris[index])));

		return iris.map((iri, index) => {
			const name = resourcesByName.get(labelNames[index])!.size === 1 ? labelNames[index] : names.nameOf(iri);

			return this._shownName(name, iri, context);
		});
	}

	/**
	 * A name as the form editor shows it: a label of several words without quotes.
	 * @param name The name in the Manchester syntax.
	 * @param iri The IRI it stands for.
	 * @param context The document.
	 * @returns The name and its token.
	 */
	private _shownName(name: string, iri: string, context: IDocumentContext): ManchesterExpressionData {
		const shown = unquoteLabels(name, [{ kind: 'entity', range: { start: 0, end: name.length }, iri }]);

		return { text: shown.text, tokens: this.describeTokens(shown.tokens, context) };
	}

	/**
	 * Read a text typed in the Manchester syntax, as the form editor shows it: its names by the
	 * names of the document, the labels of several words without quotes. The ranges of what it
	 * reads are those of the shown text.
	 * @param text The text.
	 * @param kind Whether it holds class expressions or data ranges; none for a text of names only,
	 * of whatever kind, where a class is expected.
	 * @param context The document.
	 * @param caret The offset of the caret, where completions are asked for.
	 * @param bound The IRI each name the text was shown or inserted with stands for, by name, which
	 * resolves a label that names several resources.
	 * @returns What the text reads as, its names with the labels and glyphs of their resources.
	 */
	read(text: string, kind: ClassExpressionKind | undefined, context: IDocumentContext, caret?: number, bound: Readonly<Record<string, string>> = {}): Omit<ClassExpressionReadResult, 'tokens'> & { tokens: ManchesterTokenData[] } {
		const names = this.namesOf(context);
		const quoted = names.labelQuoting.quote(text);
		const resolver = names.withBoundNames(bound, kind !== undefined);
		const result = this._reader.read(quoted.text, resolver, { expect: kind ?? 'class', caret: caret !== undefined ? quoted.quotedOffsetOf(caret) : undefined });
		const shown = (range: TextRange): TextRange => ({ start: quoted.shownOffsetOf(range.start), end: quoted.shownOffsetOf(range.end) });

		return {
			...result,
			expressions: result.expressions.map(expression => ({ ...expression, range: shown(expression.range) })),
			tokens: this.describeTokens(result.tokens.map(token => ({ ...token, range: shown(token.range) })), context),
			problems: result.problems.map(problem => ({ ...problem, range: shown(problem.range) })),
			completion: result.completion ? { ...result.completion, range: shown(result.completion.range) } : undefined
		};
	}

	/**
	 * Give the names among tokens the labels and glyphs of the resources they stand for, which their
	 * pills show.
	 * @param tokens The tokens.
	 * @param context The document, which labels the resources.
	 * @returns The tokens, the names described.
	 */
	describeTokens(tokens: readonly ManchesterSyntaxToken[], context: IDocumentContext): ManchesterTokenData[] {
		return tokens.map(token => {
			if (token.kind !== 'entity' || !token.iri) {
				return token;
			}

			const iconName = this._icons?.resolve(token.iri);

			return { ...token, label: context.getResourceLabel(token.iri).value, ...(iconName ? { iconName } : {}) };
		});
	}

	/**
	 * The names of a document, read anew once the store, the prefixes or the language changed.
	 * @param context The document.
	 * @returns The names.
	 */
	namesOf(context: IDocumentContext): ManchesterNames {
		const key = [this._store.version, context.activeLanguageTag ?? '', JSON.stringify(context.namespaces)].join('|');

		if (this._names?.context !== context || this._names.key !== key) {
			this._names = { key, context, names: new ManchesterNames(context, this._store, this._catalogue.getTermIris()) };
		}

		return this._names.names;
	}
}
