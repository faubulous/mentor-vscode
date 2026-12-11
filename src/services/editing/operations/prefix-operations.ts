import { getContentStartOffset } from '@src/utilities/triplate';
import { PrefixDeclarationKeyword, getPrefixDeclaration, isValidPrefix } from '@src/utilities/prefixed-name';
import { tokenEnd } from '@src/utilities/tokens';
import { TextEditSpec } from '@src/utilities/text-edits';
import { EditOperation } from '../edit-operation';
import { EditPlan, createPlan } from '../edit-plan';
import { EditRejectionError } from '../edit-rejection';
import { SynthesisContext } from '../synthesis-context';
import { validateIri } from '../term-validation';
import { NamespaceChangeExpectation } from './namespace-change-expectation';
import { PrefixDeclarationReader, WrittenDeclaration } from './prefix-declaration-reader';

/**
 * The `declarePrefix` operation of the edit contract.
 */
export type DeclarePrefixOperation = Extract<EditOperation, { op: 'declarePrefix' }>;

/**
 * The `renamePrefix` operation of the edit contract.
 */
export type RenamePrefixOperation = Extract<EditOperation, { op: 'renamePrefix' }>;

/**
 * The `removePrefix` operation of the edit contract.
 */
export type RemovePrefixOperation = Extract<EditOperation, { op: 'removePrefix' }>;

/**
 * The `setNamespace` operation of the edit contract.
 */
export type SetNamespaceOperation = Extract<EditOperation, { op: 'setNamespace' }>;

/**
 * The `movePrefix` operation of the edit contract.
 */
export type MovePrefixOperation = Extract<EditOperation, { op: 'movePrefix' }>;

/**
 * The keyword a document without prefix declarations gets, as the prefix definition service writes it.
 */
const DEFAULT_KEYWORD: PrefixDeclarationKeyword = 'PREFIX';

/**
 * A declaration to insert and where it goes.
 */
interface Insertion {
	/**
	 * The offset the declaration is inserted at.
	 */
	offset: number;

	/**
	 * The declaration, without line breaks.
	 */
	declaration: string;

	/**
	 * The text written before and after the declarations inserted at the offset.
	 */
	frame: { before: string; after: string };
}

/**
 * The line a declaration is written on.
 */
interface DeclarationLine {
	/**
	 * The offset the line starts at.
	 */
	start: number;

	/**
	 * The offset after the line break that ends the line, or the end of the text.
	 */
	end: number;

	/**
	 * Whether a line break ends the line.
	 */
	broken: boolean;

	/**
	 * Whether nothing but the declaration, white space and a comment is written on the line.
	 */
	ownsLine: boolean;
}

/**
 * Edits of the prefix declarations of a document.
 */
export class PrefixOperations {
	/**
	 * Reads the declarations of the document.
	 */
	private readonly _reader: PrefixDeclarationReader;

	/**
	 * Create the operations of one user action.
	 * @param _context The shared state of the action.
	 */
	constructor(private readonly _context: SynthesisContext) {
		this._reader = new PrefixDeclarationReader(_context.input.tokens);
	}

	/**
	 * Declare prefixes for namespaces, written like the declarations of the document: each on a
	 * line of its own after the last of them, or before the first that sorts after it where the
	 * settings keep them sorted and the document does. A document without declarations gets them
	 * at its start, below a frontmatter, followed by an empty line. The prefixes are added to the
	 * namespaces of the action, so the terms the other operations write use them.
	 * @param operations The operations.
	 * @returns The plan inserting the declarations, which changes no statement.
	 * @throws {EditRejectionError} If the syntax has no prefix declarations, a prefix or namespace is
	 * not valid, or the document or another operation declares the prefix for another namespace.
	 */
	declarePrefixes(operations: readonly DeclarePrefixOperation[]): EditPlan {
		const declarations = this._reader.readDeclarations();
		const insertions: Insertion[] = [];

		for (const operation of operations) {
			if (this._declare(operation)) {
				insertions.push(this._insertionOf(declarations, operation));
			}
		}

		return createPlan({ edits: this._editsOf(insertions) });
	}

	/**
	 * Check an operation and add its prefix to the namespaces of the action.
	 * @param operation The operation.
	 * @returns `true` when the prefix is new, `false` when it is declared for the namespace already.
	 * @throws {EditRejectionError} If the prefix cannot be declared.
	 */
	private _declare(operation: DeclarePrefixOperation): boolean {
		const { prefix, namespace } = operation;
		const namespaces = this._context.namespaces;

		if (!this._context.writer.abbreviates) {
			throw new EditRejectionError({ kind: 'prefixesNotSupported' });
		}

		if (!isValidPrefix(prefix)) {
			throw new EditRejectionError({ kind: 'invalidPrefix', prefix });
		}

		validateIri(namespace);

		if (namespaces[prefix] === namespace) {
			return false;
		}

		if (namespaces[prefix] !== undefined) {
			throw new EditRejectionError({ kind: 'prefixTaken', prefix });
		}

		namespaces[prefix] = namespace;

		return true;
	}

	/**
	 * Where a declaration goes and how it is written.
	 * @param declarations The declarations written in the document.
	 * @param operation The operation.
	 * @returns The insertion.
	 */
	private _insertionOf(declarations: readonly WrittenDeclaration[], operation: DeclarePrefixOperation): Insertion {
		const text = this._context.input.text;
		const eol = this._context.style.eol;
		const next = this._sortedSuccessorOf(declarations, operation.prefix);
		const last = declarations[declarations.length - 1];

		if (next) {
			return { offset: next.start, declaration: getPrefixDeclaration(next.keyword, operation.prefix, operation.namespace), frame: { before: '', after: eol } };
		}

		if (last) {
			const lineEnd = text.indexOf('\n', last.end);
			const declaration = getPrefixDeclaration(last.keyword, operation.prefix, operation.namespace);

			return lineEnd < 0
				? { offset: text.length, declaration, frame: { before: eol, after: '' } }
				: { offset: lineEnd + 1, declaration, frame: { before: '', after: eol } };
		}

		const start = getContentStartOffset(text);
		const after = text.slice(start).trim() === '' ? eol : eol + eol;

		return { offset: start, declaration: getPrefixDeclaration(DEFAULT_KEYWORD, operation.prefix, operation.namespace), frame: { before: '', after } };
	}

	/**
	 * The declaration a new prefix is inserted before to keep the declarations sorted: the first that
	 * sorts after it, where the settings keep the declarations sorted, the document has them sorted,
	 * and each starts a line.
	 * @param declarations The declarations written in the document.
	 * @param prefix The new prefix.
	 * @returns The declaration, or `undefined` when the new one goes after the last.
	 */
	private _sortedSuccessorOf(declarations: readonly WrittenDeclaration[], prefix: string): WrittenDeclaration | undefined {
		const text = this._context.input.text;
		const sorted = declarations.every((declaration, index) => index === 0 || declarations[index - 1].prefix <= declaration.prefix);
		const startsLine = (offset: number): boolean => /^[ \t]*$/.test(text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset));

		if (!this._context.input.style.sortPrefixes || !sorted) {
			return undefined;
		}

		const next = declarations.find(declaration => declaration.prefix > prefix);

		return next && startsLine(next.start) ? next : undefined;
	}

	/**
	 * The text edits of the insertions: one per offset, its declarations in the order given, each on
	 * a line of its own.
	 * @param insertions The insertions.
	 * @returns The edits.
	 */
	private _editsOf(insertions: readonly Insertion[]): TextEditSpec[] {
		const eol = this._context.style.eol;
		const byOffset = new Map<number, Insertion[]>();

		for (const insertion of insertions) {
			byOffset.set(insertion.offset, [...(byOffset.get(insertion.offset) ?? []), insertion]);
		}

		return Array.from(byOffset, ([offset, group]) => {
			const frame = group[0].frame;
			const lines = group.map(insertion => insertion.declaration).join(eol);

			return { start: offset, end: offset, newText: frame.before + lines + frame.after };
		});
	}

	/**
	 * Give a prefix another name: the prefix of its declarations and of every prefixed name written
	 * with it is replaced.
	 * @param operation The operation.
	 * @returns The plan, which changes no statement.
	 * @throws {EditRejectionError} If the document does not declare the prefix, the new prefix is
	 * not valid or is declared already.
	 */
	renamePrefix(operation: RenamePrefixOperation): EditPlan {
		const { prefix, newPrefix } = operation;
		const namespaces = this._context.namespaces;

		this._declarationsOf(prefix);

		if (newPrefix === prefix) {
			return createPlan({});
		}

		if (!isValidPrefix(newPrefix)) {
			throw new EditRejectionError({ kind: 'invalidPrefix', prefix: newPrefix });
		}

		if (namespaces[newPrefix] !== undefined) {
			throw new EditRejectionError({ kind: 'prefixTaken', prefix: newPrefix });
		}

		const edits = this._reader.readPrefixedNames(prefix).map(token => ({ start: token.startOffset, end: token.startOffset + prefix.length, newText: newPrefix }));

		namespaces[newPrefix] = namespaces[prefix];
		delete namespaces[prefix];

		return createPlan({ edits });
	}

	/**
	 * Remove the declarations of a prefix no prefixed name is written with.
	 * @param operation The operation.
	 * @returns The plan, which changes no statement.
	 * @throws {EditRejectionError} If the document does not declare the prefix, or writes names
	 * with it.
	 */
	removePrefix(operation: RemovePrefixOperation): EditPlan {
		const { prefix } = operation;
		const declarations = this._declarationsOf(prefix);
		const declares = (offset: number): boolean => declarations.some(declaration => offset >= declaration.start && offset < declaration.end);

		if (this._reader.readPrefixedNames(prefix).some(token => !declares(token.startOffset))) {
			throw new EditRejectionError({ kind: 'prefixInUse', prefix });
		}

		delete this._context.namespaces[prefix];

		return createPlan({ edits: declarations.map(declaration => this._removalOf(declaration)) });
	}

	/**
	 * Declare a prefix for another namespace: the IRI of its declaration is replaced, so the terms
	 * written with the prefix change their IRIs.
	 * @param operation The operation.
	 * @returns The plan, which expects each statement with such a term to be written anew.
	 * @throws {EditRejectionError} If the namespace is not valid, or the document does not declare
	 * the prefix once.
	 */
	setNamespace(operation: SetNamespaceOperation): EditPlan {
		const { prefix, namespace } = operation;
		const input = this._context.input;

		validateIri(namespace);

		const declaration = this._declarationOf(prefix);
		const current = this._context.namespaces[prefix];

		if (current === namespace) {
			return createPlan({});
		}

		const expectation = new NamespaceChangeExpectation(input.tokens, prefix, current, namespace);
		const iriToken = declaration.iriToken;

		this._context.namespaces[prefix] = namespace;

		return createPlan({
			edits: [{ start: iriToken.startOffset, end: tokenEnd(iriToken), newText: `<${namespace}>` }],
			expectedChanges: expectation.changesOf(input.quadContexts)
		});
	}

	/**
	 * Move the line of the declaration of a prefix before or after the line of another.
	 * @param operation The operation.
	 * @returns The plan, which changes no statement.
	 * @throws {EditRejectionError} If either prefix is not declared once, or its declaration shares
	 * its line with other text.
	 */
	movePrefix(operation: MovePrefixOperation): EditPlan {
		const text = this._context.input.text;
		const eol = this._context.style.eol;
		const moved = this._lineOf(this._declarationOf(operation.prefix));
		const target = this._lineOf(this._declarationOf(operation.target));

		if (!moved.ownsLine || !target.ownsLine) {
			throw new EditRejectionError({ kind: 'notMovable' });
		}

		const offset = operation.placement === 'before' ? target.start : target.end;

		if (operation.prefix === operation.target || offset === moved.start || offset === moved.end) {
			return createPlan({});
		}

		// A last line without a line break goes with the break of the line before it.
		const line = text.slice(moved.start, moved.end).replace(/\r?\n$/, '');
		const removal = { start: moved.broken ? moved.start : this._lineBreakBefore(moved.start), end: moved.end, newText: '' };
		const insertion = offset === text.length && !target.broken
			? { start: offset, end: offset, newText: eol + line }
			: { start: offset, end: offset, newText: line + eol };

		return createPlan({ edits: [removal, insertion] });
	}

	/**
	 * The declarations of a prefix.
	 * @param prefix The prefix.
	 * @returns The declarations, at least one.
	 * @throws {EditRejectionError} If the syntax has no prefixes or the document does not declare it.
	 */
	private _declarationsOf(prefix: string): WrittenDeclaration[] {
		if (!this._context.writer.abbreviates) {
			throw new EditRejectionError({ kind: 'prefixesNotSupported' });
		}

		const declarations = this._reader.readDeclarations().filter(declaration => declaration.prefix === prefix);

		if (declarations.length === 0) {
			throw new EditRejectionError({ kind: 'prefixGone', prefix });
		}

		return declarations;
	}

	/**
	 * The declaration of a prefix the document declares once.
	 * @param prefix The prefix.
	 * @returns The declaration.
	 * @throws {EditRejectionError} If the document does not declare it once.
	 */
	private _declarationOf(prefix: string): WrittenDeclaration {
		const declarations = this._declarationsOf(prefix);

		if (declarations.length > 1) {
			throw new EditRejectionError({ kind: 'prefixDeclaredTwice', prefix });
		}

		return declarations[0];
	}

	/**
	 * The edit removing a declaration: its line where it has one of its own, with an empty line
	 * after it where nothing but an empty line or the start of the document stands before it, else
	 * the declaration with the white space between it and the text next to it.
	 * @param declaration The declaration.
	 * @returns The edit.
	 */
	private _removalOf(declaration: WrittenDeclaration): TextEditSpec {
		const text = this._context.input.text;
		const line = this._lineOf(declaration);

		if (line.ownsLine) {
			const start = line.broken || line.start === 0 ? line.start : this._lineBreakBefore(line.start);
			const emptyBefore = line.start === 0 || /(^|\n)[ \t]*\r?\n$/.test(text.slice(0, line.start));
			const emptyAfter = /^[ \t]*\r?\n/.exec(text.slice(line.end));

			return { start, end: line.end + (emptyBefore && emptyAfter ? emptyAfter[0].length : 0), newText: '' };
		}

		const after = /^[ \t]*/.exec(text.slice(declaration.end))![0].length;
		const before = /[ \t]*$/.exec(text.slice(0, declaration.start))![0].length;

		// The white space before a declaration that ends its line goes, so the line does not end in it.
		const endsLine = /^[ \t]*(\r?\n|$)/.test(text.slice(declaration.end));

		return { start: declaration.start - (endsLine ? before : 0), end: declaration.end + after, newText: '' };
	}

	/**
	 * The line a declaration is written on.
	 * @param declaration The declaration.
	 * @returns The line.
	 */
	private _lineOf(declaration: WrittenDeclaration): DeclarationLine {
		const text = this._context.input.text;
		const start = text.lastIndexOf('\n', declaration.start - 1) + 1;
		const breakOffset = text.indexOf('\n', declaration.end);
		const end = breakOffset < 0 ? text.length : breakOffset + 1;
		const before = text.slice(start, declaration.start);
		const after = text.slice(declaration.end, breakOffset < 0 ? text.length : breakOffset);

		return { start, end, broken: breakOffset >= 0, ownsLine: /^[ \t]*$/.test(before) && /^[ \t]*(#.*)?\r?$/.test(after) };
	}

	/**
	 * The offset of the line break that ends the line before a line.
	 * @param lineStart The offset the line starts at, after a line break.
	 * @returns The offset of the break, of its carriage return where it has one.
	 */
	private _lineBreakBefore(lineStart: number): number {
		const text = this._context.input.text;

		return text[lineStart - 2] === '\r' ? lineStart - 2 : lineStart - 1;
	}
}
