import { FocusEvent, Fragment, KeyboardEvent, MouseEvent, ReactNode, useEffect, useRef, useState } from 'react';
import type { BlankNode, NamedNode } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf/ontologies';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ClassExpressionKind, ManchesterExpressionData, NamespaceData, PlaceholderRowData, PredicateData, TermData } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { useRowMenu } from '../hooks/use-row-menu';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { NestedCardsCollapseContext, holdsNestedCard } from '../state/nested-cards-collapse-context';
import { runFormEditorCommand, useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useValueReorder } from '../hooks/use-value-reorder';
import { useValueCommentMoves } from '../hooks/use-value-comment-moves';
import { FormEditorCommand } from '../form-editor-command';
import { RowReorder } from '../hooks/use-row-reorder';
import { usePredicateRange } from '../hooks/use-predicate-range';
import { useRowEditorState } from '../hooks/use-row-editor-state';
import { StatementServices } from '../hooks/use-statement-services';
import { LanguageFilter } from '../state/language-filter';
import { getDefaultValueType, getPlaceholderValueType } from '../state/new-value-type';
import { RowValue } from '../state/row-value';
import { useFormEditorContext, useKeyLabels } from '../state/form-editor-context';
import { CommentDraft, CommentScope } from '../state/comment-scope';
import { getCommentTarget } from '../state/comment-editor';
import { StatementRowEditor } from '../state/statement-row-editor';
import { IEditingController } from '../state/editing-controller.interface';
import { LiteralAnnotation } from '../state/literal-annotation';
import { PrefixProposal } from '../state/prefix-proposal';
import { StatementRowState } from '../state/statement-row-state';
import { getLiteralAnnotation, getPrefixedNameIn, PrefixedNameOf } from './datatype-labels';
import { EditedRow } from './edited-row';
import { RowActions } from './row-actions';
import { Menu } from './menu';
import { TermMarks } from '@src/utilities/term-marks';
import { focusRowField, focusRowNeighbour } from './row-focus';
import { PredicateField } from './predicate-field';
import { PredicateAnnotations } from './predicate-annotations';
import { CommentField } from './comment-field';
import { CommentLine } from './comment-line';
import { getRowErrorMessage } from './row-error-message';
import { RowError } from './row-error';
import { RowRemoveButton } from './row-remove-button';
import { StatementRowContext } from './statement-row-context';
import { StatementValueCell } from './statement-value-cell';
import { getResourceTooltipAttributes } from './resource-tooltip';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { getTermLabel } from '@src/services/resource/term-labels';
import { ValueTextEditor } from './value-text-editor';
import { ValueText } from './value-text';
import { RowGrip } from './row-grip';
import { getValueTextExpression } from '../hooks/use-value-text-editor';

/**
 * The predicates that only read but take the focus: the "type" of a header and the predicate of a
 * row of nothing but inferred values.
 */
const READ_ONLY_PREDICATE_SELECTOR = '.statement-predicate[tabindex], .statement-predicate-text[tabindex]';

/**
 * The elements of a row a click acts on itself; a click on anything else puts the focus into the
 * values of the row.
 */
const INTERACTIVE_SELECTOR = 'button, input, textarea, a, [tabindex], vscode-textfield, .comment-field, .resource-card, .resource-value-list, .resource-values';

/**
 * The header a row is, if it leads its card with the types of its resource: the row of the types
 * of an open card, on every level.
 */
export interface RowHeader {
	/**
	 * Tells the row of the types apart.
	 */
	kind: 'types';

	/**
	 * Whether the row stands in the title bar of its card, where its predicate takes no input: a
	 * press on it is one on the title bar, which toggles and drags the card.
	 */
	inTitleBar?: boolean;
}

/**
 * Properties of the {@link StatementRow} component.
 */
export interface StatementRowProps extends StatementRowContext {
	/**
	 * The property the row shows, or none for a row a new statement is typed into.
	 */
	property?: PredicateData;

	/**
	 * Edits the row; absent for a row that only reads.
	 */
	editor?: StatementRowEditor;

	/**
	 * The values the reasoner infers for the predicate of an edited row, which it shows after those
	 * it edits, read-only.
	 */
	inferredValues?: readonly TermData[];

	/**
	 * Reads what is typed and names the terms; present wherever the row is edited.
	 */
	services?: StatementServices;

	/**
	 * Whether the predicate field takes the focus when the row appears, as in a row an insert gap
	 * opened.
	 */
	autoFocus?: boolean;

	/**
	 * Asks for the comment above the property, as an insert gap does: each new number opens it for
	 * editing, empty where the property has none.
	 */
	commentRequest?: number;

	/**
	 * Turns a row for a new statement into a comment, as `#` typed first into its predicate does.
	 */
	onTypeComment?: () => void;

	/**
	 * Inserts a row for a new property above the row or below it, as its menu and its keys ask for;
	 * absent where the card takes no new property.
	 */
	onInsert?: (placement: 'above' | 'below') => void;

	/**
	 * Called when a row for a new statement is given up with Escape, so the focus goes back to where
	 * the row was asked for.
	 */
	onInsertCancelled?: () => void;

	/**
	 * The placeholder row the row is, whose predicate is given and shown faint, with a hint of its
	 * value in its empty field and the mark of a required property.
	 */
	placeholder?: PlaceholderRowData;

	/**
	 * Dismiss the placeholder row, as Escape in it does while nothing is typed, and its remove button.
	 */
	onDismiss?: () => void;

	/**
	 * The header the row is, where it leads its card.
	 */
	header?: RowHeader;

	/**
	 * Whether the row holds the label its card is titled by, which it shows in the size of a title.
	 */
	titled?: boolean;

	/**
	 * How the row moves among the rows of its card, where it takes part.
	 */
	reorder?: RowReorder;
}

/**
 * A value of a row with the view it is shown with and its index among the values.
 */
interface ShownValue {
	/**
	 * The value.
	 */
	value: RowValue;

	/**
	 * The view of the value.
	 */
	view: TermData;

	/**
	 * The index of the value among the values of the statement.
	 */
	index: number;
}

/**
 * A statement of a card on the grid of its card: the predicate, a line per literal, the resources
 * and the class expressions as one text in the Manchester syntax, and the card of a blank node or
 * the items of a list, each with the comment lines written above it, and the comment lines written
 * above the statement under its values. A row that only reads shows the predicate by its label and
 * the values as they are read. An edited row shows the same layout as fields: the predicate field,
 * a field per literal with the label of its language tag or datatype after the text, and the text
 * of its resources and expressions as an editor that is always one, in the order the document
 * writes them, followed by the nested cards of its other blank nodes. The row is dragged
 * among the rows of its card by the grip before its text, which shows while the pointer or the
 * focus is in the row, as does the button at its end that removes the property with all its
 * values; its predicate is a field like any other. A right-click on the row and Shift+F10 in it open its context menu: the folding of its nested
 * cards, Insert Above and Below, the moves, the clipboard, Copy IRI of its predicate, Reveal in
 * Editor and Remove. A header row without
 * a value asks for it with a link that turns into the input in place. The row is written when the
 * focus leaves it or Enter is pressed in a literal; Escape gives up what was typed. Keys pressed in the
 * rows of a blank node shown in the row are theirs. While the form shows one language, the
 * literals of the others are left out, and an edited row whose literals lack the language has an
 * empty field for it.
 * @param props The statement, its editor and where the row stands.
 * @returns The row.
 */
export function StatementRow({ property, editor, inferredValues = [], services, autoFocus = false, commentRequest, onTypeComment, onInsert, onInsertCancelled, placeholder, onDismiss, header, titled = false, reorder, ...context }: StatementRowProps): React.JSX.Element {
	const keyLabels = useKeyLabels();
	const state = useRowEditorState(editor);
	const rowRef = useRef<HTMLDivElement>(null);
	// Where the last press of the pointer in the row started, which tells a click on the row from the end of a selection dragged out of a field.
	const pressRef = useRef<Element | null>(null);
	const [valueFocus, setValueFocus] = useState<{ index: number; caret?: number }>();
	const [newValueFocus, setNewValueFocus] = useState(false);
	const range = usePredicateRange(editor?.subject, state?.draft.predicate, property);
	const { languageFilter = LanguageFilter.ALL, namespaces, markdownPredicates = [], classExpressions, editing } = useFormEditorContext();
	// A placeholder row starts its value as it tells, with the language the form shows where it may.
	const defaultType = (placeholder && getPlaceholderValueType(placeholder, languageFilter.language)) ?? getDefaultValueType(header !== undefined, state?.draft.values ?? [], range);
	const edited: EditedRow | undefined = editor && state && services
		? { editor, state, services, defaultType, focusNewValue: () => _focusNewValueField(rowRef.current), focusValue: (index, caret) => setValueFocus({ index, caret }) }
		: undefined;
	const values = _shownValues(state?.draft.values ?? property?.values.map(view => ({ kind: 'written' as const, view })) ?? [], services, languageFilter);
	const literals = [...values.filter(entry => _kindOf(entry.view) === 'literal'), ..._missingLanguageField(edited, languageFilter)];
	const resources = values.filter(entry => _kindOf(entry.view) === 'resource');
	const wholes = values.filter(entry => _kindOf(entry.view) === 'whole');
	const inferred = _shownValues(inferredValues.map(view => ({ kind: 'written' as const, view })), services, languageFilter);
	const predicateView = edited ? _editedPredicateView(edited.editor, edited.state, edited.services, placeholder?.label) : property?.predicate;
	const label = predicateView ? getTermLabel(predicateView) : state?.predicateText ?? '';
	const error = state ? getRowErrorMessage(state) : undefined;
	// A row of class expressions shows each of its blank nodes it can write as the text of its expression; any other row reads names only.
	const expressionKind = header || (edited && !classExpressions) ? undefined : range?.classExpression;
	const textValues = values.filter(entry => _isTextValue(entry, expressionKind));
	// The resources the reasoner infers follow the text of the values that are written, where there is one.
	const followingInferred = textValues.length > 0 ? inferred.filter(entry => _kindOf(entry.view) === 'resource').map(entry => getValueTextExpression(entry, namespaces)) : [];
	const cardWholes = wholes.filter(entry => !textValues.includes(entry));
	const rowKind = _rowKindOf(literals.length, textValues.length, cardWholes.length);
	const markdown = markdownPredicates.some(predicate => predicate.value === _predicateIriOf(predicateView));
	const [draftComment, setDraftComment] = useState<CommentDraft>();
	// A collapsed nested card shows its type without the label of its predicate, which would take
	// room from the summary, and does not ask for a missing type.
	const commentMoving = useValueCommentMoves(rowRef, {
		subject: context.visited[context.visited.length - 1],
		predicate: _predicateIriOf(predicateView),
		version: context.dataService.version,
		values: _anchoredValuesOf([...literals, ...resources, ...wholes])
	}, edited !== undefined && !header);
	const scope: CommentScope = {
		subject: context.visited[context.visited.length - 1],
		card: context.visited[0],
		predicate: _predicateIriOf(predicateView),
		version: context.dataService.version,
		draft: draftComment,
		onDraft: edited ? setDraftComment : undefined,
		onDraftDone: () => setDraftComment(undefined),
		commentMoves: commentMoving.movesOf
	};
	const renderWhole = (entry: ShownValue): React.JSX.Element => <StatementValueCell key={_wholeKeyOf(entry)} {...entry} edited={edited} comment={_commentOf(entry.value, entry.view, entry.index, scope)} scope={scope} reorder={valueReorder(entry.index)} {...context} />;
	const propertyComment = property && _propertyCommentOf(property, scope);
	const { reorderOf: valueReorder, rowDrop: valueDrop } = useValueReorder(wholes.map(entry => entry.index), edited && !header ? editor : undefined, rowRef);

	// A literal just started takes the focus once it is shown.
	useEffect(() => {
		if (valueFocus && _focusLiteralField(rowRef.current, valueFocus.index, valueFocus.caret)) {
			setValueFocus(undefined);
		}
	}, [valueFocus, state]);

	// The comment above the property opens as it is asked for.
	useEffect(() => {
		if (commentRequest !== undefined) {
			setDraftComment('property');
		}
	}, [commentRequest]);

	// The input of a new value takes the focus once the row has taken its predicate and rendered.
	useEffect(() => {
		if (newValueFocus) {
			setNewValueFocus(false);
			_focusNewValueField(rowRef.current);
		}
	}, [newValueFocus]);

	// A placeholder row leaves the focus with the row after it as it goes.
	const dismissPlaceholder = onDismiss
		? (): void => {
			if (rowRef.current?.contains(document.activeElement)) {
				focusRowNeighbour(rowRef.current);
			}

			onDismiss();
		}
		: undefined;

	const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
		// A predicate that only reads takes the focus, but no key.
		if (!_isOwnEvent(event) || (event.target instanceof Element && event.target.matches(READ_ONLY_PREDICATE_SELECTOR))) {
			return;
		}

		if (event.key === '#' && onTypeComment && editor?.isBlank && event.target instanceof Element && event.target.closest('.statement-predicate')) {
			// A comment is typed where a new statement was to be.
			event.preventDefault();
			event.stopPropagation();
			onTypeComment();
		} else if (event.key === 'Escape' && onDismiss && !editor?.state.dirty) {
			event.preventDefault();
			dismissPlaceholder?.();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			_revert(editor, onInsertCancelled);
		} else if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
			editor?.confirm();
			_moveOnAfterEnter(rowRef.current, event.target, editor);
		}
	};

	// A row of nothing but inferred values has no statement to rename or remove.
	const written = property !== undefined && property.values.length > 0;
	const onlyInferred = !written && !editor?.isNew && inferred.length > 0;
	const removeProperty = edited && !edited.editor.isNew && !header && written
		? (): void => {
			edited.editor.removeProperty();

			if (rowRef.current?.contains(document.activeElement)) {
				focusRowNeighbour(rowRef.current);
			}
		}
		: undefined;

	const renameProperty = edited && !header && !placeholder && (written || edited.editor.isNew) ? (): void => void (rowRef.current && focusRowField(rowRef.current, 'predicate')) : undefined;
	const askComment = editor && !editor.isNew && !header ? (): void => setDraftComment('property') : undefined;
	const rowActions: RowActions = {
		onInsert,
		onComment: askComment,
		onRename: renameProperty,
		onMoveUp: reorder?.moves?.onMoveUp,
		onMoveDown: reorder?.moves?.onMoveDown,
		onRemove: removeProperty
	};

	const { control: menu, nestedScope, target: menuTarget } = useRowMenu({
		rowRef,
		predicate: predicateView?.term,
		// A header leaves its menu to its card, and a row for a new statement has none yet.
		offered: header === undefined && editor?.isNew !== true,
		property,
		inferred: inferredValues,
		subject: context.visited[context.visited.length - 1],
		version: context.dataService.version,
		actions: edited ? rowActions : {},
		holdsNestedCards: cardWholes.some(entry => holdsNestedCard(entry.view))
	});

	useFormEditorCommand(rowRef, edited || menuTarget ? (command: FormEditorCommand, target: Element): boolean => {
		if (target.closest('.statement-line') !== rowRef.current) {
			return false;
		}

		if (command === 'openMenu') {
			return _openRowMenu(menu, menuTarget !== undefined, target) || header === undefined;
		}

		return edited !== undefined && _runRowCommand(command, target, { header, editor, actions: rowActions, setDraftComment });
	} : undefined);

	// A click on what is no field of the row puts the focus into its values.
	const handleClick = (event: MouseEvent<HTMLElement>): void => {
		const row = event.currentTarget;
		const onRow = event.target instanceof Element && event.target.closest('.statement-line') === row;

		// A press that started in a field and ended on the row, as a selection dragged out of the field does, leaves the field as it is.
		if (edited && onRow && !_isInFieldOf(event.target, row) && !_isInFieldOf(pressRef.current, row)) {
			focusRowField(row, 'value');
		}
	};

	const handleBlur = (event: FocusEvent<HTMLElement>): void => {
		const next = event.relatedTarget;

		if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
			editor?.leave();
		}
	};

	return (
		<div
			ref={rowRef}
			className={`statement-line is-${rowKind}-row${edited ? ' is-editable' : ''}${editor?.isNew && !header ? ' is-draft' : ''}${placeholder ? ' is-placeholder' : ''}${header ? ' is-types-row' : ''}${titled ? ' is-card-label' : ''}${reorder?.dragged ? ' is-dragged' : ''}${reorder?.dropPlacement ? ` is-drop-${reorder.dropPlacement}` : ''}${propertyComment ? ' has-comment' : ''}`}
			role="group"
			hidden={editor?.isRemoved}
			aria-label={header ? 'Type' : editor?.isNew ? 'New statement' : label}
			data-predicate={_predicateIriOf(predicateView)}
			tabIndex={edited ? -1 : undefined}
			onKeyDown={edited ? handleKeyDown : undefined}
			onBlur={edited ? handleBlur : undefined}
			onMouseDownCapture={event => { pressRef.current = event.target as Element; }}
			onClick={handleClick}
			onContextMenu={menuTarget ? menu.openOnContextMenu : undefined}
			{...(valueDrop.onDragOver ? valueDrop : commentMoving.rowDrop)}
		>
			{propertyComment && <CommentLine className="statement-property-comment">{propertyComment}</CommentLine>}
			<span className="row-gutter is-start">
				{menuTarget && <Menu control={menu} label={`Actions for ${label}`} groups={getContextMenuGroups(menuTarget, keyLabels)} />}
			</span>
			<NestedCardsCollapseContext.Provider value={nestedScope.value}>
			<div className="statement-cells">
				{reorder?.moves && <span className="row-handle"><RowGrip label={label} iconSize={16} {...reorder.moves} /></span>}
				{header && _headerPredicate(header.inTitleBar === true)}
				{!header && (
					<span
						className={`statement-predicate${_isIriLabel(predicateView, label) ? ' is-iri' : ''}`}
						{...getResourceTooltipAttributes(predicateView?.term)}
						{...getStatusLineAttributes(predicateView?.term)}
					>
						{edited && (renameProperty || onlyInferred) ? <PredicateField editor={edited.editor} state={edited.state} label={label} autoFocus={autoFocus} onPredicateTaken={() => setNewValueFocus(true)} inferred={onlyInferred} /> : _predicateText(label, onlyInferred)}
						{placeholder?.required && <span className="statement-predicate-mark is-required">{TermMarks.REQUIRED}</span>}
						{cardWholes.length > 0 && <span className="statement-predicate-count">{cardWholes.length}</span>}
						<PredicateAnnotations
							annotations={_annotationsOf(literals, edited, namespaces)}
							onOpen={edited ? index => rowRef.current?.querySelector<HTMLElement>(`[data-value-index="${index}"] .literal-field-annotation`)?.click() : undefined}
						/>
					</span>
				)}
				<span className="statement-values">
					{literals.map(entry => <StatementValueCell key={entry.index} {...entry} edited={edited} comment={_commentOf(entry.value, entry.view, entry.index, scope)} scope={scope} markdown={markdown} {...context} />)}
					{edited ? _valueTextEditor(edited, textValues, { kind: expressionKind, header: header !== undefined, scope, describesDraft: _isResourceDraft(editing, edited.editor.subject), inferred: followingInferred, hint: placeholder?.hint }) : _valueText(textValues, namespaces, scope, followingInferred)}
					{cardWholes.map(renderWhole)}
					{inferred.length > 0 && _inferredValuesOf(inferred, { context, scope, markdown, namespaces, edited: edited !== undefined, resources: followingInferred.length === 0 })}
				</span>
				{removeProperty && <RowRemoveButton onRemove={removeProperty} />}
				{dismissPlaceholder && <RowRemoveButton onRemove={dismissPlaceholder} label="Dismiss property" />}
				{error && <RowError message={error} onDismiss={state?.rejection ? () => editor?.dismissRejection() : undefined} />}
			</div>
			</NestedCardsCollapseContext.Provider>
		</div>
	);
}


/**
 * Open the menu of a row, as Shift+F10 does: under the element with the focus.
 * @param menu The menu.
 * @param hasMenu Whether the row has a menu.
 * @param target The element with the focus.
 * @returns Whether the menu opened.
 */
function _openRowMenu(menu: MenuControl, hasMenu: boolean, target: Element): boolean {
	if (!hasMenu) {
		return false;
	}

	menu.openBelow(target);

	return true;
}

/**
 * What a row needs to act on a command.
 */
interface RowCommandContext {
	/**
	 * The header the row is, if it leads its card.
	 */
	header: RowHeader | undefined;

	/**
	 * Edits the row.
	 */
	editor: StatementRowEditor | undefined;

	/**
	 * What the row does with its property.
	 */
	actions: RowActions;

	/**
	 * Opens a comment of the row.
	 */
	setDraftComment: (draft: CommentDraft) => void;
}

/**
 * Act on a command of the form editor run in a row. Moves are kept by every row of a card, so that
 * the first row moved up does not move the card. The types a card leads with, in the header of a
 * nested card or the title bar of a card of the list, leave their comment, removal, moves and menu
 * to the card.
 * @param command The command.
 * @param target The element that had the focus.
 * @param context What the row acts with.
 * @returns Whether the row acted on the command.
 */
function _runRowCommand(command: FormEditorCommand, target: Element, context: RowCommandContext): boolean {
	const { header, actions, editor, setDraftComment } = context;

	switch (command) {
		case 'insertAbove':
		case 'insertBelow':
		case 'insertPropertyAfterField':
			actions.onInsert?.(command === 'insertAbove' && header === undefined ? 'above' : 'below');
			return actions.onInsert !== undefined;
		case 'insertCommentAbove': {
			const draft = !header && editor && !editor.isNew ? _commentDraftAt(target) : undefined;

			if (draft !== undefined) {
				setDraftComment(draft);
			}

			return draft !== undefined;
		}
		case 'remove':
			actions.onRemove?.();
			return actions.onRemove !== undefined;
		case 'renameProperty':
			actions.onRename?.();
			return actions.onRename !== undefined;
		case 'moveUp':
		case 'moveDown':
			// The header of a card leaves the move to the card, which moves among the values or the
			// cards of the list.
			if (header) {
				return false;
			}

			(command === 'moveUp' ? actions.onMoveUp : actions.onMoveDown)?.();
			return true;
		default:
			return false;
	}
}

/**
 * Give up what was typed into a row, as Escape does; a row for a new statement goes, and the focus
 * goes back to where it was asked for.
 * @param editor Edits the row.
 * @param onInsertCancelled Returns the focus to where the row was asked for.
 */
function _revert(editor: StatementRowEditor | undefined, onInsertCancelled: (() => void) | undefined): void {
	const cancelled = editor?.isOpen === true;

	editor?.revert();

	if (cancelled) {
		onInsertCancelled?.();
	}
}

/**
 * Move the focus on after Enter wrote a row: from the predicate of a written row to its values, and
 * from the text of a literal to the next field of the values, as Ctrl+↓ does.
 * @param row The element of the row.
 * @param target The element Enter was pressed in.
 * @param editor Edits the row.
 */
function _moveOnAfterEnter(row: HTMLElement | null, target: EventTarget, editor: StatementRowEditor | undefined): void {
	if (!row || !(target instanceof Element) || !editor || editor.isNew) {
		return;
	}

	if (target.closest('.statement-predicate')) {
		focusRowField(row, 'value');
	} else if (target.classList.contains('literal-field-input')) {
		runFormEditorCommand('focusNextRow', target);
	}
}

/**
 * The IRI of the predicate of a row, which a card opened at a property finds the row by.
 * @param predicateView The predicate, once the row names one.
 * @returns The IRI, or `undefined`.
 */
function _predicateIriOf(predicateView: TermData | undefined): string | undefined {
	return predicateView?.term.termType === 'NamedNode' ? predicateView.term.value : undefined;
}

/**
 * The language tags and datatypes of the literals of a row, which a narrow card shows under the
 * label, as their fields name them.
 * @param literals The literals of the row.
 * @param edited The row, where it is edited.
 * @param namespaces The namespace declarations of the document.
 * @returns The annotations, by the index of their values.
 */
function _annotationsOf(literals: readonly ShownValue[], edited: EditedRow | undefined, namespaces: readonly NamespaceData[]): { index: number; annotation: string }[] {
	const prefixedNameOf: PrefixedNameOf = edited ? datatype => edited.services.resolver.viewOf(datatype).prefixedName : getPrefixedNameIn(namespaces);

	return literals.flatMap(({ view, index }) => {
		const annotation = view.term.termType === 'Literal' ? getLiteralAnnotation(view.term, prefixedNameOf) : undefined;

		return annotation ? [{ index, annotation }] : [];
	});
}

/**
 * Indicate whether a row names its predicate by the IRI, which is then cut at its start, so the
 * local name stays in view.
 * @param predicateView The predicate.
 * @param label The label the row shows.
 * @returns `true` when the label is the IRI.
 */
function _isIriLabel(predicateView: TermData | undefined, label: string): boolean {
	return predicateView?.term.termType === 'NamedNode' && label === predicateView.term.value;
}

/**
 * Indicate whether an element is in a field or another element of a row that takes its own presses,
 * rather than in the row itself or around it.
 * @param element The element.
 * @param row The row.
 * @returns `true` when the closest element that takes presses is inside the row.
 */
function _isInFieldOf(element: EventTarget | null, row: Element): boolean {
	const hit = element instanceof Element ? element.closest(INTERACTIVE_SELECTOR) : null;

	return hit !== null && !hit.contains(row);
}

/**
 * Indicate whether an event comes from the fields of a row itself rather than from the rows of a
 * blank node shown in it.
 * @param event The event.
 * @returns `true` when the closest row of its target is the row handling it.
 */
function _isOwnEvent(event: KeyboardEvent<HTMLElement>): boolean {
	return event.target instanceof Element && event.target.closest('.statement-line') === event.currentTarget;
}

/**
 * Move the focus into the text of a literal of a row, not of a row nested in it, and put the caret
 * in it.
 * @param row The element of the row.
 * @param index The index of the literal among the values.
 * @param caret Where the caret goes; at the end of the text where absent.
 * @returns Whether the literal was shown and took the focus.
 */
function _focusLiteralField(row: HTMLElement | null, index: number, caret: number | undefined): boolean {
	const input = row?.querySelector<HTMLElement>(`:scope > .statement-cells > .statement-values > .statement-value > .literal-field[data-value-index="${index}"] .literal-field-input`);

	if (!input) {
		return false;
	}

	input.focus();

	// The Markdown text of a literal opens its editor with the caret at the end as it takes the focus.
	if (input instanceof HTMLTextAreaElement) {
		const position = Math.min(caret ?? input.value.length, input.value.length);

		input.setSelectionRange(position, position);
	}

	return true;
}

/**
 * Move the focus to the field of a new value of a row, not of a row nested in it, where the row
 * has one.
 * @param row The element of the row.
 */
function _focusNewValueField(row: HTMLElement | null): void {
	row?.querySelector<HTMLElement>(':scope > .statement-cells > .statement-values > .statement-value.is-adder .input-field')?.focus();
}

/**
 * The predicate of the row of the types a card leads with: "type", as the other rows name theirs.
 * It only reads, but takes the focus, as Ctrl+↑ and Ctrl+↓ in the column of the predicates stop at
 * it. In the title bar of a card it takes no input at all: no focus and no tooltip, a press on it
 * being one on the title bar.
 * @param inTitleBar Whether the row stands in the title bar of its card.
 * @returns The predicate cell.
 */
function _headerPredicate(inTitleBar: boolean): React.JSX.Element {
	if (inTitleBar) {
		return <span className="statement-predicate">type</span>;
	}

	const type = RdfDataFactory.namedNode(RDF.type);

	return <span className="statement-predicate" tabIndex={-1} {...getResourceTooltipAttributes(type)} {...getStatusLineAttributes(type)}>type</span>;
}

/**
 * The label of a predicate that is no field. The predicate of a row of nothing but inferred values
 * is set in italics, as the values are, and takes the focus, though it only reads, so Ctrl+↑ and
 * Ctrl+↓ in the column of the predicates stop at it.
 * @param label The label.
 * @param inferred Whether the row has nothing but inferred values.
 * @returns The label.
 */
function _predicateText(label: string, inferred: boolean): React.JSX.Element {
	return inferred
		? <span className="statement-predicate-text is-inferred" tabIndex={-1}>{label}</span>
		: <span className="statement-predicate-text">{label}</span>;
}

/**
 * What the text editor of the values of an edited row is set up with.
 */
interface ValueTextEditorOptions {
	/**
	 * Whether the row takes class expressions or data ranges; none for names only.
	 */
	kind: ClassExpressionKind | undefined;

	/**
	 * The resources the reasoner infers for the row, which follow the text.
	 */
	inferred: readonly ManchesterExpressionData[];

	/**
	 * Whether the row is the types of its resource, which offers classes.
	 */
	header: boolean;

	/**
	 * Where the comments of the values are written.
	 */
	scope: CommentScope;

	/**
	 * Whether the row is of a resource not yet written, whose types are written as IRIs only.
	 */
	describesDraft: boolean;

	/**
	 * What the value is expected to be, shown in the empty field of a placeholder row.
	 */
	hint?: string;
}

/**
 * The text editor of the resources and expressions of an edited row, under the comments written
 * above them. In a row of literals or nested cards without such values it shows only while it has
 * the focus, as Ctrl+Enter in a literal or Ctrl+↓ from the row above give it, and stands after the
 * nested cards. `[` starts a new blank node, as a nested card, but in the types of a resource not
 * yet written; `"` typed where a value is to start starts a literal, outside the types of a
 * resource. A row for a new statement takes no value until its predicate is picked, and the editor
 * asks for that.
 * @param edited The row.
 * @param entries The values of the text, in order.
 * @param options What the editor is set up with.
 * @returns The editor.
 */
function _valueTextEditor(edited: EditedRow, entries: readonly ShownValue[], options: ValueTextEditorOptions): React.JSX.Element {
	const { kind, header, scope, describesDraft, inferred, hint } = options;
	const { editor } = edited;
	const onIntent = entries.length === 0 && edited.state.draft.values.length > 0;
	const starts = {
		onStartNode: header && describesDraft ? undefined : () => editor.addNode(),
		onStartText: header ? undefined : (text = '', annotation?: LiteralAnnotation, missingPrefix?: PrefixProposal) => edited.focusValue(editor.startLiteral(text, annotation, missingPrefix))
	};
	const classes = ['statement-value', 'is-adder', ...(entries.length === 0 ? ['is-after-values'] : []), ...(onIntent ? ['is-on-intent'] : [])];

	return (
		<span className={classes.join(' ')}>
			{_textCommentsOf(entries, scope)}
			<ValueTextEditor entries={entries} kind={kind} edited={edited} namesOf={header ? 'class' : 'resource'} starts={starts} inferred={inferred} placeholder={hint} />
		</span>
	);
}

/**
 * The resources and expressions of a row that only reads, as the text an edited row shows them in,
 * under the comments written above them, and those the reasoner infers after them, in italics: on
 * the same line where they all stand on one line, on a line of their own otherwise.
 * @param entries The values of the text, in order.
 * @param namespaces The namespace declarations of the document.
 * @param scope Where the comments of the values are written.
 * @param following The resources the reasoner infers for the row besides those among the values.
 * @returns The text, or nothing for a row without such values.
 */
function _valueText(entries: readonly ShownValue[], namespaces: readonly NamespaceData[], scope: CommentScope, following: readonly ManchesterExpressionData[]): React.JSX.Element | null {
	const asserted = entries.filter(entry => !entry.view.inferred);
	const inferred = [...entries.filter(entry => entry.view.inferred).map(entry => getValueTextExpression(entry, namespaces)), ...following];

	if (entries.length === 0) {
		return null;
	}

	return (
		<span className="statement-value">
			{_textCommentsOf(asserted, scope)}
			{asserted.length > 0
				? <ValueText values={asserted.map(entry => getValueTextExpression(entry, namespaces))} inferred={inferred} />
				: <ValueText className="is-inferred" values={inferred} />}
		</span>
	);
}

/**
 * The comments written above the values of the text of a row, which stand above the text, in the
 * order of the values.
 * @param entries The values of the text.
 * @param scope Where the comments are written.
 * @returns The comments.
 */
function _textCommentsOf(entries: readonly ShownValue[], scope: CommentScope): ReactNode[] {
	return entries.flatMap(({ value, view, index }) => {
		const comment = _commentOf(value, view, index, scope);

		return comment ? [<Fragment key={index}>{comment}</Fragment>] : [];
	});
}

/**
 * Indicate whether a value of a row stands in the text of its values: a resource, and in a row of
 * class expressions a blank node the text of whose expression is known.
 * @param entry The value.
 * @param kind Whether the row takes class expressions or data ranges; none for names only.
 * @returns `true` for a value of the text.
 */
function _isTextValue(entry: ShownValue, kind: ClassExpressionKind | undefined): boolean {
	const { value, view } = entry;

	if (_kindOf(view) === 'resource') {
		return true;
	}

	if (!kind || view.collection || view.term.termType !== 'BlankNode') {
		return false;
	}

	return (value.kind === 'written' ? view.manchester : value.node?.manchester) !== undefined;
}

/**
 * The kind of a row, by the values it leads with, which decides how tall it is and where its
 * predicate sits: a literal row of fields, a resource row of pills, or a nested row of the cards
 * of blank nodes and lists. A row without values is a resource row, as its text is.
 * @param literals The number of literal fields of the row.
 * @param texts The number of values in the text of the row.
 * @param wholes The number of blank nodes and lists of the row.
 * @returns The kind.
 */
function _rowKindOf(literals: number, texts: number, wholes: number): 'literal' | 'resource' | 'nested' {
	if (literals > 0) {
		return 'literal';
	}

	return texts === 0 && wholes > 0 ? 'nested' : 'resource';
}

/**
 * The comment written above a value of a row, where it has one, edited in place where the value is
 * written in the document; once asked for, an empty field above a value without a comment, which
 * writes one.
 * @param value The value.
 * @param view The view of the value.
 * @param index The index of the value among the values of the row.
 * @param scope Where the comment is written.
 * @returns The comment, or `undefined` for a value without one.
 */
function _commentOf(value: RowValue, view: TermData, index: number, scope: CommentScope): ReactNode {
	const { subject, card, predicate, version, draft, onDraftDone } = scope;
	const anchor = predicate !== undefined && view.anchor !== undefined ? { kind: 'value' as const, subject, predicate, anchor: view.anchor } : undefined;
	const asked = draft === index && anchor !== undefined;

	if (value.kind !== 'written' || (!view.comments && !asked)) {
		return undefined;
	}

	const moves = view.anchor !== undefined ? scope.commentMoves?.(view.anchor) : undefined;

	return (
		<CommentField
			className="statement-comment statement-value-comment"
			label="Comment on the value"
			lines={view.comments ?? []}
			target={anchor ? getCommentTarget(anchor) : undefined}
			subject={subject}
			card={card}
			version={version}
			autoFocus={asked}
			onLeave={asked ? onDraftDone : undefined}
			onMoveUp={moves?.onMoveUp}
			onMoveDown={moves?.onMoveDown}
			grip={moves?.grip}
		/>
	);
}

/**
 * The comment written above the property of a row, where it has one, shown above the row and
 * edited in place; once asked for, an empty field for a property without a comment, which
 * writes one.
 * @param property The property.
 * @param scope Where the comment is written.
 * @returns The comment, or `undefined` for a property without one.
 */
function _propertyCommentOf(property: PredicateData, scope: CommentScope): ReactNode {
	const { subject, card, version, draft, onDraftDone } = scope;
	const predicate = property.predicate.term;
	const anchor = predicate.termType === 'NamedNode' ? { kind: 'property' as const, subject, predicate: predicate.value } : undefined;
	const asked = draft === 'property' && anchor !== undefined;

	if (!property.comments && !asked) {
		return undefined;
	}

	return (
		<CommentField
			className="statement-comment"
			label="Comment on the property"
			lines={property.comments ?? []}
			target={anchor ? getCommentTarget(anchor) : undefined}
			subject={subject}
			card={card}
			version={version}
			autoFocus={asked}
			onLeave={asked ? onDraftDone : undefined}
		/>
	);
}

/**
 * The comment Ctrl+/ asks for where the focus is in a row: the one above the value whose field or
 * pill has the focus, else the one above the property, from its predicate or the input of a new
 * value. Nothing in a comment, which is one already.
 * @param target The element the key was pressed in.
 * @returns The comment, or `undefined` where there is none to ask for.
 */
function _commentDraftAt(target: EventTarget): CommentDraft | undefined {
	if (!(target instanceof Element) || target.closest('.comment-field')) {
		return undefined;
	}

	const value = target.closest('[data-value-index]')?.getAttribute('data-value-index');

	return value !== null && value !== undefined ? Number(value) : 'property';
}

/**
 * Where the inferred values of a row stand and what they are shown with.
 */
interface InferredValuesContext {
	/**
	 * Where the row stands.
	 */
	context: StatementRowContext;

	/**
	 * Where the comments of the values are written.
	 */
	scope: CommentScope;

	/**
	 * Whether the property of the row takes Markdown, which its text literals are rendered from.
	 */
	markdown: boolean;

	/**
	 * The namespace declarations of the document, which name the resources.
	 */
	namespaces: readonly NamespaceData[];

	/**
	 * Whether the row is edited, where the names are no links, as those of its own values are not.
	 */
	edited: boolean;

	/**
	 * Whether the resources are shown here, rather than after the text of the written values.
	 */
	resources: boolean;
}

/**
 * The values the reasoner infers for the predicate of a row, after those it shows, read-only:
 * literals on lines of their own, resources as a text as the row shows its own, in italics, their
 * names links only in a row that only reads, and blank nodes and lists whole.
 * @param inferred The values.
 * @param where Where the values stand and what they are shown with.
 * @returns The values.
 */
function _inferredValuesOf(inferred: readonly ShownValue[], where: InferredValuesContext): React.JSX.Element {
	const { context, scope, markdown, namespaces, edited } = where;
	const cellOf = (entry: ShownValue): React.JSX.Element => <StatementValueCell key={entry.index} {...entry} comment={_commentOf(entry.value, entry.view, entry.index, scope)} scope={scope} markdown={markdown} {...context} />;
	const resources = where.resources ? inferred.filter(entry => _kindOf(entry.view) === 'resource') : [];

	return (
		<span className="statement-inferred-values">
			{inferred.filter(entry => _kindOf(entry.view) === 'literal').map(cellOf)}
			{resources.length > 0 && (
				<span className="statement-value">
					<ValueText className="is-inferred" links={!edited} values={resources.map(entry => getValueTextExpression(entry, namespaces))} />
				</span>
			)}
			{inferred.filter(entry => _kindOf(entry.view) === 'whole').map(cellOf)}
		</span>
	);
}

/**
 * The values of a row the form shows, with the views they are shown with.
 * @param values The values.
 * @param services Gives typed terms their views, where the row is edited.
 * @param languageFilter Which literals are shown.
 * @returns The values in order, those of other languages left out.
 */
function _shownValues(values: readonly RowValue[], services: StatementServices | undefined, languageFilter: LanguageFilter): ShownValue[] {
	return values.flatMap((value, index): ShownValue[] => {
		const view = value.kind === 'written' ? value.view : value.node?.copyOf ?? services?.resolver.viewOf(value.term) ?? { term: value.term, editable: false };

		return languageFilter.shows(view.term) ? [{ value, view, index }] : [];
	});
}

/**
 * The empty field of the language an edited row lacks. It takes the index the value typed into it
 * gets, so the field stays the same while it turns into that value.
 * @param edited The row, if it is edited.
 * @param languageFilter Which language is shown.
 * @returns The field, or nothing when the row does not lack the language.
 */
function _missingLanguageField(edited: EditedRow | undefined, languageFilter: LanguageFilter): ShownValue[] {
	const values = edited?.state.draft.values;

	if (!edited || edited.editor.isNew || !values || languageFilter.language === undefined || !languageFilter.lacksLanguage(values)) {
		return [];
	}

	const term = RdfDataFactory.literal('', languageFilter.language);

	return [{ value: { kind: 'term', term }, view: { term, editable: true }, index: values.length }];
}

/**
 * How a value is laid out: a literal on a line of its own, a resource as a pill in the box of the
 * resources, and a blank node or a list whole, as it is read.
 * @param view The view of the value.
 * @returns The kind.
 */
function _kindOf(view: TermData): 'literal' | 'resource' | 'whole' {
	if (view.collection || view.term.termType === 'BlankNode') {
		return 'whole';
	}

	return view.term.termType === 'Literal' ? 'literal' : 'resource';
}

/**
 * The view of the predicate an edited row names, once it names one, with the label of the option
 * it was picked from where the document does not describe it.
 * @param editor Edits the row, and keeps the label of a picked predicate.
 * @param state The state of the row.
 * @param services Gives the predicate its label.
 * @param givenLabel The label a placeholder row gives its predicate, where it is one.
 * @returns The view, or `undefined` while the row names no predicate.
 */
function _editedPredicateView(editor: StatementRowEditor, state: StatementRowState, services: StatementServices, givenLabel: string | undefined): TermData | undefined {
	if (!state.draft.predicate) {
		return undefined;
	}

	const view = services.resolver.viewOf(RdfDataFactory.namedNode(state.draft.predicate));

	return view.label ? view : { ...view, label: editor.labelOfPicked(state.draft.predicate) ?? givenLabel };
}

/**
 * The key of a value that stands whole in its row: a blank node by its identifier, so its card stays
 * the same element as it moves among the values, anything else by its index.
 * @param entry The value.
 * @returns The key.
 */
function _wholeKeyOf(entry: ShownValue): string {
	return entry.view.term.termType === 'BlankNode' ? `node-${entry.view.term.value}` : `value-${entry.index}`;
}

/**
 * The values of a row the document writes, with their anchors, in the order the row shows them.
 * @param values The values shown.
 * @returns The index and the anchor of each.
 */
function _anchoredValuesOf(values: readonly ShownValue[]): { index: number; anchor: number }[] {
	return values.flatMap(({ value, view, index }) => value.kind === 'written' && view.anchor !== undefined ? [{ index, anchor: view.anchor }] : []);
}

/**
 * Whether a resource is one not yet written, which the edit of its types describes.
 * @param editing The editing of the form, where it can be edited.
 * @param subject The resource.
 * @returns `true` for a draft resource.
 */
function _isResourceDraft(editing: IEditingController | undefined, subject: NamedNode | BlankNode): boolean {
	return subject.termType === 'NamedNode' && editing?.isResourceDraft(subject) === true;
}
