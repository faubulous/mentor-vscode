/**
 * Why an edit of the form editor was not applied. The host tells what went wrong, with the terms
 * it concerns, and the webview puts it into words. Free of imports from 'vscode'.
 */
export type EditProblem =
	/**
	 * The document changed after the edit was built from it.
	 */
	| { kind: 'staleVersion' }
	/**
	 * The text of the document does not parse, so an edit could not be verified against it.
	 */
	| { kind: 'syntaxErrors' }
	/**
	 * The form editor cannot write the document, such as a template or a document of a syntax it
	 * does not edit.
	 */
	| { kind: 'readOnly' }
	/**
	 * A value the edit refers to is no longer written where the form showed it.
	 */
	| { kind: 'valueMoved' }
	/**
	 * The resource the edit is about is no longer described in the document.
	 */
	| { kind: 'resourceGone' }
	/**
	 * The resource no longer carries the predicate the edit changes.
	 */
	| { kind: 'predicateGone' }
	/**
	 * The resource already carries the predicate a predicate is to be renamed to.
	 */
	| { kind: 'predicateTaken' }
	/**
	 * The edit would remove the last statements about a resource.
	 */
	| { kind: 'lastStatements' }
	/**
	 * A value is listed twice among the values of a predicate.
	 */
	| { kind: 'duplicateValue' }
	/**
	 * The values are written in separate statements, which keep the order they are written in.
	 */
	| { kind: 'separateStatements' }
	/**
	 * Comments stand between the values, which therefore cannot change their order.
	 */
	| { kind: 'commentsBetweenValues' }
	/**
	 * A property is written in more than one place, or apart from the property it is to move next
	 * to, so the order of the two cannot change.
	 */
	| { kind: 'separateBlocks' }
	/**
	 * The statement the edit continues is not ended by a period.
	 */
	| { kind: 'statementNotEnded' }
	/**
	 * The syntax of the document has no lists.
	 */
	| { kind: 'listsNotSupported' }
	/**
	 * The syntax of the document has no anonymous blank nodes written in place.
	 */
	| { kind: 'nodesNotSupported' }
	/**
	 * The syntax of the document has no prefix declarations.
	 */
	| { kind: 'prefixesNotSupported' }
	/**
	 * A prefix is not valid.
	 */
	| { kind: 'invalidPrefix'; prefix: string }
	/**
	 * The document declares the prefix for another namespace.
	 */
	| { kind: 'prefixTaken'; prefix: string }
	/**
	 * The document no longer declares a prefix the edit changes.
	 */
	| { kind: 'prefixGone'; prefix: string }
	/**
	 * Prefixed names are written with a prefix that is to be removed.
	 */
	| { kind: 'prefixInUse'; prefix: string }
	/**
	 * The document declares a prefix more than once, so it is not clear which declaration the edit
	 * changes.
	 */
	| { kind: 'prefixDeclaredTwice'; prefix: string }
	/**
	 * A comment the edit refers to is no longer where the form showed it.
	 */
	| { kind: 'commentGone' }
	/**
	 * The form editor does not write the comments of documents of this syntax.
	 */
	| { kind: 'commentsNotSupported' }
	/**
	 * A resource to describe anew is described in the document already.
	 */
	| { kind: 'resourceTaken' }
	/**
	 * A resource to describe anew has no type, which it is described by.
	 */
	| { kind: 'resourceWithoutTypes' }
	/**
	 * Pasted text states no statements in Turtle, read with the prefixes the document declares.
	 */
	| { kind: 'unreadablePaste' }
	/**
	 * A resource or a comment cannot move one place: nothing it can change places with stands next
	 * to it, the resource is described in more than one block, or more than blank lines stand
	 * between it and its neighbour.
	 */
	| { kind: 'notMovable' }
	/**
	 * An IRI is empty.
	 */
	| { kind: 'emptyIri' }
	/**
	 * An IRI is not valid.
	 */
	| { kind: 'invalidIri'; iri: string }
	/**
	 * A language tag is not valid.
	 */
	| { kind: 'invalidLanguageTag'; tag: string }
	/**
	 * A term that is neither an IRI nor a blank node stands as a subject.
	 */
	| { kind: 'invalidSubject' }
	/**
	 * A term that is neither an IRI, a blank node nor a literal stands as an object.
	 */
	| { kind: 'invalidObject' }
	/**
	 * An anonymous blank node is referred to by name, which the syntax cannot write.
	 */
	| { kind: 'anonymousBlankNode' }
	/**
	 * The operations of one action change overlapping parts of the document.
	 */
	| { kind: 'overlappingEdits' }
	/**
	 * The host does not know an operation.
	 */
	| { kind: 'unsupportedOperation'; op: string }
	/**
	 * The edited text would not state what the edit meant to change.
	 */
	| { kind: 'verificationFailed' }
	/**
	 * VS Code did not apply the edit as it was planned.
	 */
	| { kind: 'notApplied' };
