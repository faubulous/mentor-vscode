import { FocusEvent, KeyboardEvent, MouseEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { RDF } from '@faubulous/mentor-rdf/ontologies';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { StatementValue } from '@src/services/editing/statement-value';
import { ManchesterExpressionData, NamespaceData, PredicateData, TermData, TermSearchTargetType } from '../form-editor-model';
import { MenuControl } from '../hooks/use-menu';
import { useRowMenu } from '../hooks/use-row-menu';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { ContextMenuActions } from '../state/context-menu-target';
import { getValueMenuActions, ValueMenuTools } from '../state/value-menu-actions';
import { NestedCardsCollapseContext, holdsNestedCard } from '../state/nested-cards-collapse-context';
import { runFormEditorCommand, useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useValueReorder } from '../hooks/use-value-reorder';
import { useValueCommentMoves } from '../hooks/use-value-comment-moves';
import { FormEditorCommand } from '../form-editor-command';
import { RowReorder } from '../hooks/use-row-reorder';
import { usePredicateDrag } from '../hooks/use-predicate-drag';
import { usePredicateRange } from '../hooks/use-predicate-range';
import { useRowEditorState } from '../hooks/use-row-editor-state';
import { StatementServices } from '../hooks/use-statement-services';
import { LanguageFilter } from '../state/language-filter';
import { DefaultValueType, getDefaultAnnotation, getDefaultValueType, startsLiteral } from '../state/new-value-type';
import { ValueInputTarget } from '../state/value-input-target';
import { RowValue } from '../state/row-value';
import { useFormEditorContext, useKeyLabels } from '../state/form-editor-context';
import { CommentDraft, CommentScope } from '../state/comment-scope';
import { getCommentTarget } from '../state/comment-editor';
import { StatementRowEditor } from '../state/statement-row-editor';
import { StatementRowState } from '../state/statement-row-state';
import { DragHandle } from '../state/drag-handle';
import { getLiteralAnnotation, getPrefixedNameIn, PrefixedNameOf } from './datatype-labels';
import { EditedRow } from './edited-row';
import { RowActions } from './row-actions';
import { Menu } from './menu';
import { focusRowField, focusRowNeighbour } from './row-focus';
import { PredicateField } from './predicate-field';
import { PredicateAnnotations } from './predicate-annotations';
import { CommentField } from './comment-field';
import { CommentLine } from './comment-line';
import { ResourceValues } from './resource-values';
import { getRowErrorMessage } from './row-error-message';
import { RowError } from './row-error';
import { StatementRowContext } from './statement-row-context';
import { StatementValueCell } from './statement-value-cell';
import { LiteralAnnotationPickerSelection } from './literal-annotation-picker-items';
import { getResourceTooltipAttributes } from './resource-tooltip';
import { getStatusLineAttributes } from '../hooks/use-status-line-subject';
import { getTermLabel } from '@src/services/resource/term-labels';
import { TermValue } from './term-value';
import { ResourceValue } from './resource-value';
import { getManchesterExpression, ManchesterField } from './manchester-field';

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
 * The header of the nested card of a blank node, which the row of its type leads.
 */
interface NestedCardHeader {
	/**
	 * Tells the header of a nested card apart.
	 */
	kind: 'type';

	/**
	 * Whether the card shows only its header.
	 */
	collapsed: boolean;

	/**
	 * The other properties of the node, named in the header of a collapsed card without a type.
	 */
	summary: string;

	/**
	 * The comment written at the head of the node, shown in the header as its caption.
	 */
	caption?: ReactNode;

	/**
	 * Collapse or expand the card.
	 */
	onToggle: () => void;

	/**
	 * What drags the node among the values of its row: the type label of the card, or the line of
	 * its type while the card is collapsed; absent where the node does not move so.
	 */
	drag?: DragHandle;
}

/**
 * The row of the types of an expanded card of the list, which leads its rows.
 */
interface CardTypesHeader {
	/**
	 * Tells the types of a card of the list apart.
	 */
	kind: 'types';
}

/**
 * The header a row is, if it leads its card with the types of its resource: the header of a nested
 * card, or the row of the types of a card of the list.
 */
export type RowHeader = NestedCardHeader | CardTypesHeader;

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
 * as pills in one box, and the card of a blank node or the items of a list, each with the comment
 * lines written above it, and the comment lines written above the statement under its values. A
 * row that only reads shows the predicate by its label and the values as they are read. An edited
 * row shows the same layout as fields that are plain at rest and draw their box on intent: the
 * predicate field, a field per literal with the label of its language tag or datatype after the
 * text, and one box of the resources as pills and the blank nodes as their nested cards, in the
 * order the document writes them, with the input of the next value after them. The row is dragged
 * among the rows of its card by its predicate label while the label is not being edited. A
 * right-click on the row and Shift+F10 in it open its context menu: the folding of its nested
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
export function StatementRow({ property, editor, inferredValues = [], services, autoFocus = false, commentRequest, onTypeComment, onInsert, onInsertCancelled, header, titled = false, reorder, ...context }: StatementRowProps): React.JSX.Element {
	const keyLabels = useKeyLabels();
	const state = useRowEditorState(editor);
	const rowRef = useRef<HTMLDivElement>(null);
	// Where the last press of the pointer in the row started, which tells a click on the row from the end of a selection dragged out of a field.
	const pressRef = useRef<Element | null>(null);
	const [valueFocus, setValueFocus] = useState<{ index: number; caret?: number }>();
	const [newValueFocus, setNewValueFocus] = useState(false);
	const predicateDrag = usePredicateDrag(reorder?.moves);
	const range = usePredicateRange(editor?.subject, state?.draft.predicate, property);
	const defaultType = getDefaultValueType(header !== undefined, state?.draft.values ?? [], range);
	const edited: EditedRow | undefined = editor && state && services
		? { editor, state, services, defaultType, focusNewValue: () => _focusNewValueField(rowRef.current), focusValue: (index, caret) => setValueFocus({ index, caret }) }
		: undefined;
	const { languageFilter = LanguageFilter.ALL, namespaces, markdownPredicates = [], classExpressions } = useFormEditorContext();
	const values = _shownValues(state?.draft.values ?? property?.values.map(view => ({ kind: 'written' as const, view })) ?? [], services, languageFilter);
	const literals = [...values.filter(entry => _kindOf(entry.view) === 'literal'), ..._missingLanguageField(edited, languageFilter)];
	const resources = values.filter(entry => _kindOf(entry.view) === 'resource');
	const wholes = values.filter(entry => _kindOf(entry.view) === 'whole');
	const inferred = _shownValues(inferredValues.map(view => ({ kind: 'written' as const, view })), services, languageFilter);
	const predicateView = edited ? _editedPredicateView(edited.editor, edited.state, edited.services) : property?.predicate;
	const label = predicateView ? getTermLabel(predicateView) : state?.predicateText ?? '';
	const error = state ? getRowErrorMessage(state) : undefined;
	// A row of class expressions shows each of its blank nodes as the text of its expression, where it can read what is typed into it.
	const expressionKind = header || (edited && !classExpressions) ? undefined : range?.classExpression;
	const expressionOf = (entry: ShownValue): ManchesterExpressionData | undefined => expressionKind ? getManchesterExpression(entry.value, entry.view) : undefined;
	const cardWholes = wholes.filter(entry => !expressionOf(entry));
	const rowKind = _rowKindOf(literals.length, resources.length, cardWholes.length);
	const markdown = markdownPredicates.some(predicate => predicate.value === _predicateIriOf(predicateView));
	const [draftComment, setDraftComment] = useState<CommentDraft>();
	// A collapsed nested card shows its type without the label of its predicate, which would take
	// room from the summary, and does not ask for a missing type.
	const folded = header?.kind === 'type' && header.collapsed;
	const headerDrag = header?.kind === 'type' ? header.drag : undefined;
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
	// The inferred resources of an edited row stand in its box, after the resources it edits. The
	// types of a collapsed nested card only read: they are edited once the card is expanded.
	const boxed = edited !== undefined && !folded;
	const inferredResources = inferred.filter(entry => _kindOf(entry.view) === 'resource');
	// The blank nodes of an edited row stand in its box, which the focus reaches as one field; a list is a box of its own.
	const boxedWholes = boxed ? wholes.filter(entry => !entry.view.collection) : [];
	const ownWholes = boxed ? wholes.filter(entry => entry.view.collection) : wholes;
	const renderWhole = (entry: ShownValue): React.JSX.Element => {
		const expression = expressionOf(entry);

		return expression && expressionKind
			? <ManchesterField key={`expression-${entry.index}`} expression={expression} kind={expressionKind} {...entry} edited={edited} />
			: <StatementValueCell key={_wholeKeyOf(entry)} {...entry} edited={edited} comment={_commentOf(entry.value, entry.view, entry.index, scope)} scope={scope} reorder={valueReorder(entry.index)} {...context} />;
	};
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

	const renameProperty = edited && !header && (written || edited.editor.isNew) ? (): void => void (rowRef.current && focusRowField(rowRef.current, 'predicate')) : undefined;
	const askComment = editor && !editor.isNew && !header ? (): void => setDraftComment('property') : undefined;
	const rowActions: RowActions = {
		onInsert,
		onComment: askComment,
		onRename: renameProperty,
		onMoveUp: reorder?.moves?.onMoveUp,
		onMoveDown: reorder?.moves?.onMoveDown,
		onRemove: removeProperty
	};

	const { control: menu, nestedScope, target: menuTarget, valueTools } = useRowMenu({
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
			className={`statement-line is-${rowKind}-row${edited ? ' is-editable' : ''}${editor?.isNew && !header ? ' is-draft' : ''}${header?.kind === 'type' ? ' is-card-header' : header ? ' is-types-row' : ''}${titled ? ' is-card-label' : ''}${folded ? ' is-folded' : ''}${reorder?.dragged ? ' is-dragged' : ''}${reorder?.dropPlacement ? ` is-drop-${reorder.dropPlacement}` : ''}${propertyComment ? ' has-comment' : ''}`}
			role="group"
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
				{header?.kind === 'type' && _chevron(header)}
			</span>
			<NestedCardsCollapseContext.Provider value={nestedScope.value}>
			<div className={`statement-cells${folded && headerDrag ? ' is-draggable' : ''}`} {..._dragAttributesOf(folded ? headerDrag : undefined)}>
				{header && !folded && _headerPredicate(headerDrag)}
				{!header && (
					<span
						className={`statement-predicate${_isIriLabel(predicateView, label) ? ' is-iri' : ''}${predicateDrag.className}`}
						{...getResourceTooltipAttributes(predicateView?.term)}
						{...getStatusLineAttributes(predicateView?.term)}
						draggable={predicateDrag.draggable}
						onFocus={predicateDrag.onFocus}
						onBlur={predicateDrag.onBlur}
						onClick={predicateDrag.onClick}
						onDragStart={predicateDrag.onDragStart}
						onDragEnd={predicateDrag.onDragEnd}
					>
						{edited && (renameProperty || onlyInferred) ? <PredicateField editor={edited.editor} state={edited.state} label={label} autoFocus={autoFocus} onPredicateTaken={() => setNewValueFocus(true)} inferred={onlyInferred} /> : _predicateText(label, onlyInferred)}
						{cardWholes.length > 0 && <span className="statement-predicate-count">{cardWholes.length}</span>}
						<PredicateAnnotations
							annotations={_annotationsOf(literals, edited, namespaces)}
							onOpen={edited ? index => rowRef.current?.querySelector<HTMLElement>(`[data-value-index="${index}"] .literal-field-annotation`)?.click() : undefined}
						/>
					</span>
				)}
				<span className="statement-values">
					{literals.map(entry => <StatementValueCell key={entry.index} {...entry} edited={edited} comment={_commentOf(entry.value, entry.view, entry.index, scope)} scope={scope} markdown={markdown} {...context} />)}
					{boxed && edited ? _resourceBox(edited, resources, { header: header?.kind, inferred: inferredResources.map(entry => entry.view), scope, wholes: boxedWholes, renderWhole, menuTools: valueTools, boxActions: { revealInEditor: menuTarget?.actions.revealInEditor } }) : !edited || folded ? _resourcePills(resources, context, scope) : undefined}
					{ownWholes.map(renderWhole)}
					{inferred.length > 0 && _inferredValuesOf(boxed ? inferred.filter(entry => _kindOf(entry.view) !== 'resource') : inferred, context, scope, markdown)}
					{header?.kind === 'type' && header.collapsed && resources.length === 0 && inferredResources.length === 0 && _collapsedSummaryOf(header)}
					{header?.kind === 'type' && header.caption && <span className="nested-card-caption">{header.caption}</span>}
				</span>
				{error && <RowError message={error} onDismiss={state?.rejection ? () => editor?.dismissRejection() : undefined} />}
			</div>
			</NestedCardsCollapseContext.Provider>
		</div>
	);
}

/**
 * What the header of a collapsed nested card names where it has no type to show: the other
 * properties of the node.
 * @param header The header.
 * @returns The summary, or nothing when the node has no other properties.
 */
function _collapsedSummaryOf(header: NestedCardHeader): React.JSX.Element | null {
	return header.summary ? <span className="nested-card-summary">{header.summary}</span> : null;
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
 * The button that collapses and expands the nested card of a blank node, a Tab stop while the card
 * is collapsed.
 * @param header The header of the card.
 * @returns The button.
 */
function _chevron(header: NestedCardHeader): React.JSX.Element {
	return (
		<button type="button" className="icon-button is-small nested-card-chevron" tabIndex={header.collapsed ? 0 : -1} aria-expanded={!header.collapsed} aria-label={header.collapsed ? 'Expand' : 'Collapse'} title={header.collapsed ? 'Expand' : 'Collapse'} onClick={header.onToggle}>
			<vscode-icon name={header.collapsed ? 'chevron-right' : 'chevron-down'} size={14}></vscode-icon>
		</button>
	);
}

/**
 * The predicate of the row of the types a card leads with: "type", as the other rows name theirs.
 * It only reads, but takes the focus, as Ctrl+↑ and Ctrl+↓ in the column of the predicates stop at
 * it. In the header of a nested card that moves among the values of its row, the card is dragged
 * by it.
 * @param drag What drags the nested card, where it moves so.
 * @returns The predicate cell.
 */
function _headerPredicate(drag: DragHandle | undefined): React.JSX.Element {
	const type = RdfDataFactory.namedNode(RDF.type);

	return <span className={`statement-predicate${drag ? ' is-draggable' : ''}`} tabIndex={-1} {...getResourceTooltipAttributes(type)} {...getStatusLineAttributes(type)} {..._dragAttributesOf(drag)}>type</span>;
}

/**
 * The attributes that make an element the handle a thing is dragged by.
 * @param drag What drags the thing; none gives no attributes.
 * @returns The attributes.
 */
function _dragAttributesOf(drag: DragHandle | undefined): Partial<DragHandle> & { draggable?: boolean } {
	return drag ? { draggable: true, onDragStart: drag.onDragStart, onDragEnd: drag.onDragEnd } : {};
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
 * What the box of the resources of an edited row shows besides them, and what its menu reaches with.
 */
interface ResourceBoxOptions {
	/**
	 * The kind of header the row is, where it is one.
	 */
	header?: RowHeader['kind'];

	/**
	 * The resources the reasoner infers, which stand after the others.
	 */
	inferred: readonly TermData[];

	/**
	 * Where the comments of the values are written.
	 */
	scope: CommentScope;

	/**
	 * The blank nodes the box holds as their nested cards.
	 */
	wholes: readonly ShownValue[];

	/**
	 * Renders the nested card of a blank node.
	 */
	renderWhole: (entry: ShownValue) => ReactNode;

	/**
	 * What the menu of a value reaches beyond the box with.
	 */
	menuTools: ValueMenuTools;

	/**
	 * The commands of the menu of the box where no value is at the caret.
	 */
	boxActions: Pick<ContextMenuActions, 'revealInEditor'>;
}

/**
 * The box of the resources of an edited row, with the input of the next value after the pills, and
 * the blank nodes of the row among them as their nested cards, each on a line of its own, which
 * the arrows select as they do a pill. After a nested card the input shows only while it has the
 * focus; in a row of literals the box stands after them and shows only while it has the focus, as
 * Ctrl+Enter in a literal or Ctrl+↓ from the row above give it. It offers the terms of the workspace, the type of a resource its classes, and shows no
 * hint. `[` typed into the empty input starts a new blank node where a new value starts as a
 * resource. A row for a new statement takes no value until its predicate is picked, and its input
 * asks for that.
 * @param edited The row.
 * @param resources The resources of the row.
 * @param options What the box shows besides the resources, and what its menu reaches with.
 * @returns The box.
 */
function _resourceBox(edited: EditedRow, resources: readonly ShownValue[], options: ResourceBoxOptions): React.JSX.Element {
	const { header, inferred, scope, wholes, renderWhole, menuTools, boxActions } = options;
	const entries = [...resources, ...wholes].sort((first, second) => first.index - second.index);
	const blocks = new Map(wholes.map(entry => [entry.index, entry]));
	const isType = header !== undefined;
	const { editor, state, defaultType, services } = edited;
	const awaitsPredicate = editor.isNew && state.draft.predicate === undefined;
	const targetAt = (at: number): ValueInputTarget | undefined => _pendingTargetAt(entries, at, state.pendingTarget);
	const editing = entries.findIndex(entry => state.pendingTarget?.kind === 'replace' && entry.index === state.pendingTarget.index);
	// After literals the input shows once it has the focus.
	const onIntent = entries.length === 0 && state.draft.values.length > 0 && state.pendingText === '';
	const classes = ['statement-value', 'is-adder', ...(resources.length === 0 ? ['is-after-values'] : []), ...(onIntent ? ['is-on-intent'] : [])];

	return (
		<span className={classes.join(' ')}>
			<ResourceValues
				resources={entries.map(({ value, view, index }) => ({ view, index, comment: blocks.has(index) ? undefined : _commentOf(value, view, index, scope) }))}
				renderBlock={(_, position) => {
					const whole = blocks.get(entries[position].index);

					return whole ? renderWhole(whole) : undefined;
				}}
				inferred={inferred}
				targetType={_targetTypeOf(isType, defaultType)}
				statement={isType ? undefined : { subject: editor.subject, predicate: state.draft.predicate }}
				pendingText={state.pendingText}
				placeholder={awaitsPredicate ? 'Pick a property first' : ''}
				readOnly={awaitsPredicate}
				onPendingInput={(text, caret, at) => _inputPending(edited, text, caret, targetAt(at))}
				onPick={(option, at) => editor.pickValue(option, targetAt(at))}
				onCreate={() => editor.commitPending()}
				onRemove={indexes => editor.removeValues(indexes)}
				onMove={(from, to) => editor.moveValues(from, to)}
				onCopy={services.clipboard ? positions => services.clipboard?.copy(_copiedValuesOf(editor, entries, inferred, positions), editor.version) : undefined}
				onPaste={services.clipboard ? (text, at) => void _pasteValues(edited, text, targetAt(at)) : undefined}
				onStartNode={!header && defaultType.type === 'resource' ? at => editor.addNode(targetAt(at)?.index) : undefined}
				editing={editing >= 0 ? editing : undefined}
				onEdit={position => _editInPlace(edited, entries[position])}
				onCancelEdit={() => editor.cancelPending()}
				onStartText={isType ? undefined : () => edited.focusValue(editor.startLiteral(''))}
				newValueType={isType ? undefined : { languages: edited.services.languages, onPick: selection => _pickNewValueType(edited, selection) }}
				valueActionsOf={position => getValueMenuActions(entries[position]?.view ?? inferred[position - entries.length], menuTools)}
				boxActions={boxActions}
			/>
		</span>
	);
}

/**
 * The values of the box of a row put on the clipboard: those the row edits as its editor copies
 * them, and those the reasoner infers, which follow them, as their terms.
 * @param editor The editor of the row.
 * @param entries The values the box edits, in order.
 * @param inferred The values inferred, after them.
 * @param positions The places of the values among the values of the box, in order.
 * @returns The values to copy, in order.
 */
function _copiedValuesOf(editor: StatementRowEditor, entries: readonly ShownValue[], inferred: readonly TermData[], positions: readonly number[]): StatementValue[] {
	const edited = positions.filter(position => position < entries.length).map(position => entries[position].index);
	const inferredValues = positions.filter(position => position >= entries.length).map((position): StatementValue => ({ kind: 'term', term: inferred[position - entries.length].term }));

	return [...editor.copiedValuesOf(edited), ...inferredValues];
}

/**
 * Take the text typed for a new value: where a new value starts as a literal, the text goes into a
 * literal of its own, with the datatype a range names, which takes the focus with the caret where
 * it was; text for a resource stays in the input, which goes where it stands. The text of a value
 * edited in place is always read as a resource.
 * @param edited The row.
 * @param text The text.
 * @param caret Where the caret stands in the text.
 * @param target Where the text goes.
 */
function _inputPending(edited: EditedRow, text: string, caret: number, target: ValueInputTarget | undefined): void {
	if (target?.kind !== 'replace' && startsLiteral(text, edited.defaultType)) {
		edited.focusValue(edited.editor.startLiteral(text, getDefaultAnnotation(edited.defaultType)), caret);
	} else {
		edited.editor.inputPending(text, target);
	}
}

/**
 * Add the values pasted text states where the caret stands, or take the text as typed into the
 * input where it states none, as plain words do.
 * @param edited The row.
 * @param text The text.
 * @param target Where the values go.
 */
async function _pasteValues(edited: EditedRow, text: string, target: ValueInputTarget | undefined): Promise<void> {
	const values = await edited.services.clipboard?.readPasted(text);

	if (values) {
		edited.editor.pasteValues(values, target?.index);
	} else {
		_inputPending(edited, text, text.length, target);
	}
}

/**
 * Where text typed into the gap of the caret among the values of a box goes: in the place of the
 * value edited in place, before the value after the gap, or after the values.
 * @param entries The values of the box, in order.
 * @param at The gap.
 * @param current Where the text goes now.
 * @returns The target.
 */
function _pendingTargetAt(entries: readonly ShownValue[], at: number, current: ValueInputTarget | undefined): ValueInputTarget | undefined {
	if (current?.kind === 'replace') {
		return current;
	}

	return at < entries.length ? { kind: 'insert', index: entries[at].index } : undefined;
}

/**
 * Edit a resource value in place, as a double click on it does: its label goes into the input,
 * where it stood, and taken as it is keeps the value.
 * @param edited The row.
 * @param entry The value.
 */
function _editInPlace(edited: EditedRow, entry: ShownValue): void {
	if (entry.view.term.termType === 'NamedNode') {
		edited.editor.editValue(entry.index, getTermLabel(entry.view));
	}
}

/**
 * Give the text typed for a new value what was picked for it from the annotation picker of its
 * type: a datatype or a language makes a literal of it, which takes the focus; resource keeps it in
 * the input, as it is.
 * @param edited The row.
 * @param selection What the item picked gives the text.
 */
function _pickNewValueType(edited: EditedRow, selection: LiteralAnnotationPickerSelection): void {
	if (selection.type === 'literal') {
		edited.focusValue(edited.editor.startLiteral(edited.state.pendingText.trim(), selection.annotation, selection.missingPrefix));
	}
}

/**
 * The type of terms the input of the next value of a row offers: classes for the type of a
 * resource, resources where a new value starts as a resource, none where it starts as text.
 * @param isType Whether the row is the type of a resource.
 * @param defaultType The type a new value starts as.
 * @returns The type of terms, or `undefined` for none.
 */
function _targetTypeOf(isType: boolean, defaultType: DefaultValueType): TermSearchTargetType | undefined {
	if (isType) {
		return 'class';
	}

	return defaultType.type === 'resource' ? 'resource' : undefined;
}

/**
 * The kind of a row, by the values it leads with, which decides how tall it is and where its
 * predicate sits: a literal row of fields, a resource row of pills, or a nested row of the cards
 * of blank nodes and lists. A row without values is a resource row, as its input is.
 * @param literals The number of literal fields of the row.
 * @param resources The number of pills of the row.
 * @param wholes The number of blank nodes and lists of the row.
 * @returns The kind.
 */
function _rowKindOf(literals: number, resources: number, wholes: number): 'literal' | 'resource' | 'nested' {
	if (literals > 0) {
		return 'literal';
	}

	return resources === 0 && wholes > 0 ? 'nested' : 'resource';
}

/**
 * The resources of a row that only reads, as pills that lead to them; a pill with a comment takes a
 * line of its own, under its comment.
 * @param resources The resources of the row.
 * @param context Where the row stands.
 * @param scope Where the comments of the values are written.
 * @returns The pills, or nothing for a row without resources.
 */
function _resourcePills(resources: readonly ShownValue[], context: StatementRowContext, scope: CommentScope): React.JSX.Element | null {
	if (resources.length === 0) {
		return null;
	}

	return (
		<span className="statement-value">
			<span className="resource-value-list">
				{resources.map(({ value, view, index }) => {
					const comment = _commentOf(value, view, index, scope);
					const pill = <TermValue key={index} view={view} {...context} />;

					// A pill with a comment takes a line of its own, under its comment.
					return comment ? <span key={index} className="resource-value-line">{comment}{pill}</span> : pill;
				})}
			</span>
		</span>
	);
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
 * The values the reasoner infers for the predicate of an edited row, after those it edits, as a
 * row that only reads shows them: literals on lines of their own, resources as pills, and blank
 * nodes and lists whole. The pills are not links, as the pills of the values the row edits are not.
 * @param inferred The values.
 * @param context Where the row stands.
 * @param scope Where the comments of the values are written.
 * @param markdown Whether the property of the row takes Markdown, which its text literals are rendered from.
 * @returns The values.
 */
function _inferredValuesOf(inferred: readonly ShownValue[], context: StatementRowContext, scope: CommentScope, markdown: boolean): React.JSX.Element {
	const cellOf = (entry: ShownValue): React.JSX.Element => <StatementValueCell key={entry.index} {...entry} comment={_commentOf(entry.value, entry.view, entry.index, scope)} scope={scope} markdown={markdown} {...context} />;
	const resources = inferred.filter(entry => _kindOf(entry.view) === 'resource');

	return (
		<span className="statement-inferred-values">
			{inferred.filter(entry => _kindOf(entry.view) === 'literal').map(cellOf)}
			{resources.length > 0 && (
				<span className="statement-value">
					<span className="resource-value-list">
						{resources.map(({ view, index }) => <ResourceValue key={index} view={view} />)}
					</span>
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
 * @returns The view, or `undefined` while the row names no predicate.
 */
function _editedPredicateView(editor: StatementRowEditor, state: StatementRowState, services: StatementServices): TermData | undefined {
	if (!state.draft.predicate) {
		return undefined;
	}

	const view = services.resolver.viewOf(RdfDataFactory.namedNode(state.draft.predicate));

	return view.label ? view : { ...view, label: editor.labelOfPicked(state.draft.predicate) };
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
