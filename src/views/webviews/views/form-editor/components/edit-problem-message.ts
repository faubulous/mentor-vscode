import { EditProblem } from '@src/services/editing/edit-problem';
import { getReadOnlyMessage } from './read-only-message';

/**
 * Put into words why the host did not apply an edit.
 * @param problem What went wrong.
 * @returns The message shown to the user.
 */
export function getEditProblemMessage(problem: EditProblem): string {
	switch (problem.kind) {
		case 'staleVersion':
			return 'The document changed before the edit was applied. Try again.';
		case 'syntaxErrors':
			return getReadOnlyMessage('syntaxErrors');
		case 'readOnly':
			return 'This document cannot be edited in the form editor.';
		case 'valueMoved':
			return 'The value is no longer at the place it was shown at.';
		case 'resourceGone':
			return 'The resource is no longer described in the document.';
		case 'predicateGone':
			return 'The resource does not carry this predicate any more.';
		case 'predicateTaken':
			return 'The resource already carries this predicate.';
		case 'resourceTaken':
			return 'The document describes a resource with this IRI already.';
		case 'resourceWithoutTypes':
			return 'A new resource needs a type.';
		case 'unreadablePaste':
			return 'The pasted text is no Turtle the document can read.';
		case 'notMovable':
			return 'This cannot move there: it is written in more than one place, or other text stands next to it.';
		case 'lastStatements':
			return 'These are the last statements about the resource. Delete the resource to remove it.';
		case 'duplicateValue':
			return 'A value is listed twice.';
		case 'separateStatements':
			return 'Values written in separate statements keep their order.';
		case 'commentsBetweenValues':
			return 'Values with comments between them cannot change their order.';
		case 'separateBlocks':
			return 'Properties written in separate blocks of statements keep their order.';
		case 'statementNotEnded':
			return 'The statement is not ended by a period.';
		case 'listsNotSupported':
			return 'Lists cannot be written in the syntax of this document.';
		case 'nodesNotSupported':
			return 'Nested blank nodes cannot be written in the syntax of this document.';
		case 'prefixesNotSupported':
			return 'Prefixes cannot be declared in the syntax of this document.';
		case 'invalidPrefix':
			return `'${problem.prefix}' is not a valid prefix.`;
		case 'prefixTaken':
			return `The document already declares the prefix '${problem.prefix}' for another namespace.`;
		case 'prefixGone':
			return `The document no longer declares the prefix '${problem.prefix}:'.`;
		case 'prefixInUse':
			return `Names in the document are written with '${problem.prefix}:'. Write them otherwise before removing the prefix.`;
		case 'prefixDeclaredTwice':
			return `The document declares '${problem.prefix}:' more than once. Edit the declarations in the text editor.`;
		case 'commentGone':
			return 'The comment is no longer where it was shown.';
		case 'commentsNotSupported':
			return 'Comments of documents in this syntax cannot be edited in the form editor.';
		case 'emptyIri':
			return 'An IRI must not be empty.';
		case 'invalidIri':
			return `'${problem.iri}' is not a valid IRI.`;
		case 'invalidLanguageTag':
			return `'${problem.tag}' is not a valid language tag.`;
		case 'invalidSubject':
			return 'Only an IRI or a blank node can be the subject of a statement.';
		case 'invalidObject':
			return 'Only an IRI, a blank node or a literal can be the object of a statement.';
		case 'anonymousBlankNode':
			return 'An anonymous blank node cannot be referred to by name.';
		case 'overlappingEdits':
			return 'The changes overlap in the document. Make them one at a time.';
		case 'unsupportedOperation':
			return `The form editor cannot carry out '${problem.op}'.`;
		case 'verificationFailed':
			return 'The edit would have changed the document in a way the form did not intend, so it was not applied.';
		case 'notApplied':
			return 'The edit could not be applied to the document.';
	}
}
