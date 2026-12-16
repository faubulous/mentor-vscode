import { RDF } from '@faubulous/mentor-rdf';
import { Literal, Quad, Quad_Object, Quad_Subject } from '@rdfjs/types';

/**
 * No counts, which a lookup answers where the document uses nothing.
 */
const NO_COUNTS: ReadonlyMap<string, number> = new Map();

/**
 * How one document uses its terms: how many subjects have each type, which predicates the subjects
 * of some types use, and which values, value types, datatypes and languages each predicate has. It
 * is read in one pass over the statements of the document and does not read the store, so
 * suggestions can follow the conventions of the document without counting again on every
 * keystroke; the counts of the predicates of a set of types are kept once asked for.
 */
export class DocumentUsageStatistics {
	/**
	 * The IRIs of the resources the document describes, in the order they were read.
	 */
	private readonly _subjects: readonly string[];

	/**
	 * The number of subjects of each type.
	 */
	private readonly _typeCounts = new Map<string, number>();

	/**
	 * The keys of the subjects of each type.
	 */
	private readonly _subjectsByType = new Map<string, string[]>();

	/**
	 * The predicates each subject uses, by the key of the subject.
	 */
	private readonly _subjectPredicates = new Map<string, ReadonlySet<string>>();

	/**
	 * The number of subjects that use each predicate, by the types and the subject left out they
	 * were counted for.
	 */
	private readonly _predicateCounts = new Map<string, ReadonlyMap<string, number>>();

	/**
	 * The number of statements of each predicate with each IRI as their value, by predicate.
	 */
	private readonly _valueCounts = new Map<string, Map<string, number>>();

	/**
	 * The number of values of each predicate whose resource has each type, by predicate.
	 */
	private readonly _valueTypeCounts = new Map<string, Map<string, number>>();

	/**
	 * The number of literal values of each predicate with each datatype, by predicate.
	 */
	private readonly _datatypeCounts = new Map<string, Map<string, number>>();

	/**
	 * The number of literal values of each predicate with each language tag, by predicate.
	 */
	private readonly _languageCounts = new Map<string, Map<string, number>>();

	/**
	 * The number of literal values of the document with each language tag.
	 */
	private readonly _documentLanguageCounts = new Map<string, number>();

	/**
	 * The IRIs of the predicates the document uses, in the order they were read.
	 */
	private readonly _predicates: readonly string[];

	/**
	 * Count how the statements of a document use their terms.
	 * @param quads The statements the document asserts.
	 */
	private constructor(quads: Iterable<Quad>) {
		const subjects = new Map<string, { types: Set<string>; predicates: Set<string> }>();
		const objects = new Map<string, Map<string, number>>();
		const predicates = new Set<string>();

		for (const quad of quads) {
			const predicate = quad.predicate.value;
			const subject = _getOrCreate(subjects, _getResourceKey(quad.subject), () => ({ types: new Set<string>(), predicates: new Set<string>() }));

			predicates.add(predicate);
			subject.predicates.add(predicate);

			if (predicate === RDF.type && quad.object.termType === 'NamedNode') {
				subject.types.add(quad.object.value);
			}

			if (quad.object.termType === 'Literal') {
				this._countLiteral(predicate, quad.object);
			} else if (quad.object.termType === 'NamedNode' || quad.object.termType === 'BlankNode') {
				_increment(_getOrCreate(objects, predicate, () => new Map()), _getResourceKey(quad.object));
			}
		}

		this._subjects = Array.from(subjects.keys()).filter(key => !_isBlankNodeKey(key));
		this._predicates = Array.from(predicates);
		this._countSubjects(subjects);
		this._countValues(objects, subjects);
	}

	/**
	 * Count how the statements of a document use their terms.
	 * @param quads The statements the document asserts.
	 * @returns The statistics.
	 */
	static fromQuads(quads: Iterable<Quad>): DocumentUsageStatistics {
		return new DocumentUsageStatistics(quads);
	}

	/**
	 * Get the resources the document describes by an IRI.
	 * @returns The IRIs, in the order they were read.
	 */
	getSubjects(): readonly string[] {
		return this._subjects;
	}

	/**
	 * Get the predicates the document uses.
	 * @returns The IRIs, in the order they were read.
	 */
	getPredicates(): readonly string[] {
		return this._predicates;
	}

	/**
	 * Get the types the document gives its subjects, with how many subjects have each.
	 * @returns The number of subjects by the IRI of the type, in the order they were read.
	 */
	getTypeCounts(): ReadonlyMap<string, number> {
		return this._typeCounts;
	}

	/**
	 * Get how many subjects have any of some types, each subject once.
	 * @param types The IRIs of the types.
	 * @param comparedSubject The subject the others are compared with, such as the one a form edits:
	 * it is left out, and only subjects of its kind are counted, named resources for a named one and
	 * blank nodes for a blank node, as the class expressions of an ontology are written otherwise
	 * than its named classes.
	 * @returns The number of subjects.
	 */
	getSubjectCount(types: readonly string[], comparedSubject?: Quad_Subject): number {
		return this._getSubjectsOfTypes(types, comparedSubject).size;
	}

	/**
	 * Get the predicates the subjects of any of some types use, with how many subjects use each,
	 * each subject once.
	 * @param types The IRIs of the types.
	 * @param comparedSubject The subject the others are compared with, such as the one a form edits:
	 * it is left out, as its own statements tell nothing about how the others are written, and only
	 * subjects of its kind are counted, as {@link getSubjectCount} counts them.
	 * @returns The number of subjects by the IRI of the predicate.
	 */
	getPredicateCounts(types: readonly string[], comparedSubject?: Quad_Subject): ReadonlyMap<string, number> {
		const key = [...[...types].sort(), comparedSubject ? _getResourceKey(comparedSubject) : ''].join('\n');
		let counts = this._predicateCounts.get(key);

		if (!counts) {
			const counted = new Map<string, number>();

			for (const subject of this._getSubjectsOfTypes(types, comparedSubject)) {
				for (const predicate of this._subjectPredicates.get(subject) ?? []) {
					_increment(counted, predicate);
				}
			}

			counts = counted.size > 0 ? counted : NO_COUNTS;
			this._predicateCounts.set(key, counts);
		}

		return counts;
	}

	/**
	 * Get the IRIs a predicate has as its values, with how often it has each.
	 * @param predicate The IRI of the predicate.
	 * @returns The number of statements by the IRI of the value.
	 */
	getValueCounts(predicate: string): ReadonlyMap<string, number> {
		return this._valueCounts.get(predicate) ?? NO_COUNTS;
	}

	/**
	 * Get the types the document gives the resources a predicate has as its values, with how many
	 * values have each.
	 * @param predicate The IRI of the predicate.
	 * @returns The number of values by the IRI of the type.
	 */
	getValueTypeCounts(predicate: string): ReadonlyMap<string, number> {
		return this._valueTypeCounts.get(predicate) ?? NO_COUNTS;
	}

	/**
	 * Get the datatypes of the literal values of a predicate, with how many values have each.
	 * @param predicate The IRI of the predicate.
	 * @returns The number of values by the IRI of the datatype.
	 */
	getDatatypeCounts(predicate: string): ReadonlyMap<string, number> {
		return this._datatypeCounts.get(predicate) ?? NO_COUNTS;
	}

	/**
	 * Get the language tags of the literal values of a predicate, or of the whole document, with
	 * how many values have each.
	 * @param predicate The IRI of the predicate; none for all literals of the document.
	 * @returns The number of values by the language tag.
	 */
	getLanguageCounts(predicate?: string): ReadonlyMap<string, number> {
		return predicate === undefined ? this._documentLanguageCounts : this._languageCounts.get(predicate) ?? NO_COUNTS;
	}

	/**
	 * Count a literal value of a predicate by its datatype and its language.
	 * @param predicate The IRI of the predicate.
	 * @param literal The value.
	 */
	private _countLiteral(predicate: string, literal: Literal): void {
		_increment(_getOrCreate(this._datatypeCounts, predicate, () => new Map()), literal.datatype.value);

		if (literal.language) {
			_increment(_getOrCreate(this._languageCounts, predicate, () => new Map()), literal.language);
			_increment(this._documentLanguageCounts, literal.language);
		}
	}

	/**
	 * Get the subjects of any of some types.
	 * @param types The IRIs of the types.
	 * @param comparedSubject The subject the others are compared with: left out, and only subjects
	 * of its kind are kept.
	 * @returns The keys of the subjects.
	 */
	private _getSubjectsOfTypes(types: readonly string[], comparedSubject: Quad_Subject | undefined): Set<string> {
		const subjects = new Set(types.flatMap(type => this._subjectsByType.get(type) ?? []));

		if (!comparedSubject) {
			return subjects;
		}

		const blank = comparedSubject.termType === 'BlankNode';

		subjects.delete(_getResourceKey(comparedSubject));

		for (const subject of subjects) {
			if (_isBlankNodeKey(subject) !== blank) {
				subjects.delete(subject);
			}
		}

		return subjects;
	}

	/**
	 * Count the subjects of each type, and keep the subjects of each type and their predicates.
	 * @param subjects The types and predicates of each subject.
	 */
	private _countSubjects(subjects: ReadonlyMap<string, { types: ReadonlySet<string>; predicates: ReadonlySet<string> }>): void {
		for (const [key, { types, predicates }] of subjects) {
			if (types.size > 0) {
				this._subjectPredicates.set(key, predicates);
			}

			for (const type of types) {
				_increment(this._typeCounts, type);
				_getOrCreate(this._subjectsByType, type, () => []).push(key);
			}
		}
	}

	/**
	 * Count the IRI values of each predicate and the types the document gives its values.
	 * @param objects The number of statements of each predicate with each resource as its value.
	 * @param subjects The types of each subject.
	 */
	private _countValues(objects: ReadonlyMap<string, ReadonlyMap<string, number>>, subjects: ReadonlyMap<string, { types: ReadonlySet<string> }>): void {
		for (const [predicate, counts] of objects) {
			const valueCounts = new Map<string, number>();
			const typeCounts = new Map<string, number>();

			for (const [key, count] of counts) {
				if (!_isBlankNodeKey(key)) {
					valueCounts.set(key, count);
				}

				for (const type of subjects.get(key)?.types ?? []) {
					_increment(typeCounts, type, count);
				}
			}

			this._valueCounts.set(predicate, valueCounts);
			this._valueTypeCounts.set(predicate, typeCounts);
		}
	}
}

/**
 * The key of a resource among the subjects and values: the IRI, or the label of a blank node after
 * `_:`, which no IRI starts with.
 * @param term The resource.
 * @returns The key.
 */
function _getResourceKey(term: Quad_Subject | Quad_Object): string {
	return term.termType === 'BlankNode' ? `_:${term.value}` : term.value;
}

/**
 * Indicate whether a key of a resource is that of a blank node.
 * @param key The key.
 * @returns `true` where it is.
 */
function _isBlankNodeKey(key: string): boolean {
	return key.startsWith('_:');
}

/**
 * Get the entry of a key in a map, created where there is none yet.
 * @param map The map; added to.
 * @param key The key.
 * @param create Creates the entry.
 * @returns The entry.
 */
function _getOrCreate<T>(map: Map<string, T>, key: string, create: () => T): T {
	let value = map.get(key);

	if (value === undefined) {
		value = create();
		map.set(key, value);
	}

	return value;
}

/**
 * Add to the count of a key.
 * @param counts The counts; changed.
 * @param key The key.
 * @param by How much to add.
 */
function _increment(counts: Map<string, number>, key: string, by = 1): void {
	counts.set(key, (counts.get(key) ?? 0) + by);
}
