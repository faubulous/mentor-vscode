import { XSD } from '@faubulous/mentor-rdf/ontologies';
import { PlaceholderRowData, PredicateRangeData } from '../form-editor-model';
import { LiteralAnnotation } from './literal-annotation';
import { RowValue } from './row-value';

/**
 * What the text typed for a new value makes: a resource, or a literal.
 */
export type NewValueType = 'resource' | 'literal';

/**
 * The type a new value of a property starts as, and the datatype of a literal where a range names
 * one.
 */
export interface DefaultValueType {
	/**
	 * Whether a new value starts as a literal or as a resource.
	 */
	type: NewValueType;

	/**
	 * The IRI of the datatype a range gives the literal, `xsd:string` included; absent where no range
	 * names one.
	 */
	datatype?: string;

	/**
	 * The language tag a new literal is written with, as a placeholder row gives it.
	 */
	language?: string;
}

/**
 * The type a new value of a row starts as, by the first rule that applies: the type of a resource
 * takes resources; a range or shape of the predicate decides; else the type of
 * the last value of the row; else the type of the property, as of an object property; else text.
 * @param isTypeRow Whether the row holds the types of a resource, as the row a card leads with.
 * @param values The values of the row.
 * @param range What the store tells about the values of the predicate, if anything.
 * @returns The type.
 */
export function getDefaultValueType(isTypeRow: boolean, values: readonly RowValue[], range: PredicateRangeData | undefined): DefaultValueType {
	if (isTypeRow) {
		return { type: 'resource' };
	}

	if (range?.source === 'range') {
		return range.type === 'literal' && range.datatype ? { type: 'literal', datatype: range.datatype } : { type: range.type };
	}

	const last = values[values.length - 1];

	if (last) {
		return { type: (last.kind === 'written' ? last.view.term : last.term).termType === 'Literal' ? 'literal' : 'resource' };
	}

	return { type: range?.type ?? 'literal' };
}

/**
 * The type the value of a placeholder row starts as, where the row tells it: a resource, a literal
 * of the datatype it names, or text in a language: the one the form shows, where the schema allows
 * it, else the one the row names.
 * @param placeholder The placeholder row.
 * @param shownLanguage The language the form shows, where it shows one.
 * @returns The type, or `undefined` where the row does not tell it.
 */
export function getPlaceholderValueType(placeholder: PlaceholderRowData, shownLanguage: string | undefined): DefaultValueType | undefined {
	if (placeholder.valueType === 'resource') {
		return { type: 'resource' };
	}

	if (placeholder.valueType !== 'literal' && placeholder.language === undefined) {
		return undefined;
	}

	if (placeholder.datatype) {
		return { type: 'literal', datatype: placeholder.datatype };
	}

	const allowed = shownLanguage !== undefined && (!placeholder.languageIn || placeholder.languageIn.includes(shownLanguage));
	const language = allowed ? shownLanguage : placeholder.language;

	return language ? { type: 'literal', language } : { type: 'literal' };
}

/**
 * Indicate whether the text typed for a new value starts a literal at once, which then takes the
 * text in its own field: where a new value starts as a literal, from the first character. Text
 * for a resource stays in the input.
 * @param text The text typed so far.
 * @param defaultType The type a new value starts as.
 * @returns `true` when the text starts a literal.
 */
export function startsLiteral(text: string, defaultType: DefaultValueType): boolean {
	return defaultType.type === 'literal' && text.trim() !== '';
}

/**
 * The annotation a literal started for a new value gets: the language a placeholder row gives it,
 * else the datatype a range names, where it is not plain text.
 * @param defaultType The type a new value starts as.
 * @returns The annotation.
 */
export function getDefaultAnnotation(defaultType: DefaultValueType): LiteralAnnotation {
	if (defaultType.language) {
		return { language: defaultType.language };
	}

	return defaultType.datatype && defaultType.datatype !== XSD.string ? { datatype: defaultType.datatype } : {};
}
