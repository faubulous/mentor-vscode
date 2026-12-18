import { ValidationConfiguration } from '@src/services/core/configuration/validation-configuration';
import { ValidationSuppression } from '@src/services/core/configuration/validation-suppression';
import { ShaclDocumentLocation, matchesPathKey } from './shacl-validation-configuration';

/**
 * Answers where the shapes of the workspace apply, as the scopes and exclusions of the validation
 * section of the repository configuration say. Every path and glob is relative to the workspace
 * root. A shapes graph without a scope applies to the whole workspace; several scopes of the same
 * shapes graph add up, and exclusions remove files from them.
 */
export class ValidationScopeResolver {
	/**
	 * @param _configuration The validation section of the repository configuration.
	 * @param _rdfExtensions The file extensions of RDF documents, which extension-less globs match.
	 */
	constructor(
		private readonly _configuration: ValidationConfiguration,
		private readonly _rdfExtensions: readonly string[]
	) { }

	/**
	 * Whether a shapes graph applies to a document.
	 * @param shapesGraph The location of the shapes graph.
	 * @param document The location of the document.
	 */
	appliesTo(shapesGraph: ShaclDocumentLocation, document: ShaclDocumentLocation): boolean {
		const scopes = this._configuration.scopes.filter(scope => this._matchesAny(scope.shapes, shapesGraph));

		if (scopes.length > 0 && !scopes.some(scope => this._matchesAny(scope.files, document))) {
			return false;
		}

		return !this._configuration.exclusions.some(exclusion =>
			exclusion.kind === 'shapesGraph' &&
			this._matchesAny(exclusion.shapes, shapesGraph) &&
			this._matchesAny(exclusion.files, document)
		);
	}

	/**
	 * Gives the IRIs of the node shapes and property shapes that are excluded from a document.
	 * @param document The location of the document.
	 */
	getExcludedShapes(document: ShaclDocumentLocation): Set<string> {
		const result = new Set<string>();

		for (const exclusion of this._configuration.exclusions) {
			if (exclusion.kind === 'shape' && this._matchesAny(exclusion.files, document)) {
				result.add(exclusion.shape);
			}
		}

		return result;
	}

	/**
	 * Gives the suppressions that concern a document: every result suppression, since it names its
	 * focus node, and the severity overrides without files or with files that match the document.
	 * @param document The location of the document.
	 */
	getSuppressions(document: ShaclDocumentLocation): ValidationSuppression[] {
		return this._configuration.suppressions.filter(suppression =>
			suppression.kind === 'result' ||
			suppression.files === undefined ||
			this._matchesAny(suppression.files, document)
		);
	}

	/**
	 * Whether a document is left out of the workspace graph as data: it is not validated and does
	 * not count for collisions and counters.
	 * @param document The location of the document.
	 */
	isExcludedAsData(document: ShaclDocumentLocation): boolean {
		return this._configuration.exclusions.some(exclusion => exclusion.kind === 'data' && this._matchesAny(exclusion.data, document));
	}

	/**
	 * Whether any of several paths or globs matches a location.
	 * @param patterns The paths or globs.
	 * @param location The location.
	 */
	private _matchesAny(patterns: readonly string[], location: ShaclDocumentLocation): boolean {
		return patterns.some(pattern => matchesPathKey(pattern, location, this._rdfExtensions));
	}
}
