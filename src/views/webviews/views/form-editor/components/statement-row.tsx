import { FocusEvent, KeyboardEvent, MouseEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { NamedNode } from '@rdfjs/types';
import { RDF } from '@faubulous/mentor-rdf/ontologies';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { StatementValue } from '@src/services/editing/statement-value';
import { ScopeKey } from '@src/utilities/config-scope';
import { NamespaceData, PredicateData, TermData, TermSearchTargetType } from '../form-editor-model';
import { MenuControl, useMenu } from '../hooks/use-menu';
import { runFormEditorCommand, useFormEditorCommand } from '../hooks/use-form-editor-command';
import { useValueReorder } from '../hooks/use-value-reorder';
import { useValueCommentMoves } from '../hooks/use-value-comment-moves';
import { FormEditorCommand } from '../form-editor-command';
import { RowReorder } from '../hooks/use-row-reorder';
import { usePredicateRange } from '../hooks/use-predicate-range';
import { useRowEditorState } from '../hooks/use-row-editor-state';
import { StatementServices } from '../hooks/use-statement-services';
import { LanguageFilter } from '../state/language-filter';
import { DefaultValueType, getDefaultAnnotation, getDefaultValueType, startsLiteral } from '../state/new-value-type';
import { ValueInputTarget } from '../state/value-input-target';
import { RowValue } from '../state/row-value';
import { useFormEditorContext } from '../state/form-editor-context';
import { CommentDraft, CommentScope } from '../state/comment-scope';
import { getCommentTarget } from '../state/comment-editor';
import { StatementRowEditor } from '../state/statement-row-editor';
import { StatementRowState } from '../state/statement-row-state';
import { PinnedProperties, usePinnedProperties } from '../state/pinned-properties-context';
import { getLiteralAnnotation, getPrefixedNameIn, PrefixedNameOf } from './datatype-labels';
import { EditedRow } from './edited-row';
import { RowHandle } from './row-handle';
import { RowMenu, RowMenuActions, RowMenuProps, nextPinScopeOf } from './row-menu';
import { RowPinBar } from './row-pin-bar';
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
import { getTermLabel } from '@src/services/resource/term-labels';
import { TermValue } from './term-value';
import { ValuePill } from './value-pill';

/**
 * The predicates that only read but take the focus: the "type" of a header and the predicate of a
 * row of nothing but inferred values.
 */
const READ_ONLY_PREDICATE_SELECTOR = '.statement-predicate[tabindex], .statement-predicate-text[tabindex]';

/**
 * The elements of a row a click acts on itself; a click on anything else puts the focus into the
 * values of the row.
 */
const INTERACTIVE_SELECTOR = 'button, input, textarea, a, [tabindex], vscode-textfield, .comment-field, .resource-card, .value-pills, .resource-values';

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
	 * The other properties of the node, named in the header while the card is collapsed.
	 */
	summary: string;

	/**
	 * The pinned properties the node has, with their values, which the header shows in place of
	 * the summary while the card is collapsed.
	 */
	pinned?: PinnedSummaryItem[];

	/**
	 * The comment written at the head of the node, shown in the header as its caption.
	 */
	caption?: ReactNode;

	/**
	 * Collapse or expand the card.
	 */
	onToggle: () => void;
}

/**
 * A pinned property of a nested card as its collapsed header names it.
 */
interface PinnedSummaryItem {
	/**
	 * The label of the predicate.
	 */
	label: string;

	/**
	 * The values, by their labels.
	 */
	text: string;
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
 * order the document writes them, with the input of the next value after them. The handle
 * before it moves it among the rows of its card and opens its menu, which pins the property and
 * removes it; the × at its end removes it with all its values, as its shortcut does in the row, and
 * a bar on the edge of the card marks a pinned property. A header row without a value
 * asks for it with a link that turns into the input in place. The row is written when the focus
 * leaves it or Enter is pressed in a literal; Escape gives up what was typed. Keys pressed in the
 * rows of a blank node shown in the row are theirs. While the form shows one language, the
 * literals of the others are left out, and an edited row whose literals lack the language has an
 * empty field for it.
 * @param props The statement, its editor and where the row stands.
 * @returns The row.
 */
export function StatementRow({ property, editor, inferredValues = [], services, autoFocus = false, commentRequest, onTypeComment, onInsert, onInsertCancelled, header, titled = false, reorder, ...context }: StatementRowProps): React.JSX.Element {
	const state = useRowEditorState(editor);
	const rowRef = useRef<HTMLDivElement>(null);
	// Where the last press of the pointer in the row started, which tells a click on the row from the end of a selection dragged out of a field.
	const pressRef = useRef<Element | null>(null);
	const [valueFocus, setValueFocus] = useState<{ index: number; caret?: number }>();
	const [newValueFocus, setNewValueFocus] = useState(false);
	const range = usePredicateRange(editor?.subject, state?.draft.predicate, property);
	const defaultType = getDefaultValueType(header !== undefined, state?.draft.values ?? [], range);
	const edited: EditedRow | undefined = editor && state && services
		? { editor, state, services, defaultType, focusNewValue: () => _focusNewValueField(rowRef.current), focusValue: (index, caret) => setValueFocus({ index, caret }) }
		: undefined;
	const { languageFilter = LanguageFilter.ALL, pinScopes = [], namespaces } = useFormEditorContext();
	const menu = useMenu({ contextMenuAtButton: true });
	const cardPins = usePinnedProperties();
	const values = _shownValues(state?.draft.values ?? property?.values.map(view => ({ kind: 'written' as const, view })) ?? [], services, languageFilter);
	const literals = [...values.filter(entry => _kindOf(entry.view) === 'literal'), ..._missingLanguageField(edited, languageFilter)];
	const resources = values.filter(entry => _kindOf(entry.view) === 'resource');
	const wholes = values.filter(entry => _kindOf(entry.view) === 'whole');
	const inferred = _shownValues(inferredValues.map(view => ({ kind: 'written' as const, view })), services, languageFilter);
	const predicateView = edited ? _editedPredicateView(edited.editor, edited.state, edited.services) : property?.predicate;
	const label = predicateView ? getTermLabel(predicateView) : state?.predicateText ?? '';
	const error = state ? getRowErrorMessage(state) : undefined;
	const rowKind = _rowKindOf(literals.length, resources.length, wholes.length);
	const [draftComment, setDraftComment] = useState<CommentDraft>();
	// A collapsed nested card shows its type without the label of its predicate, which would take
	// room from the summary, and does not ask for a missing type.
	const folded = header?.kind === 'type' && header.collapsed;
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
	const menuActions: RowMenuActions = {
		onInsert,
		onComment: askComment,
		onRename: renameProperty,
		onMoveUp: reorder?.grip?.onMoveUp,
		onMoveDown: reorder?.grip?.onMoveDown,
		onRemove: removeProperty
	};

	useFormEditorCommand(rowRef, edited ? (command: FormEditorCommand, target: Element): boolean => {
		if (target.closest('.statement-line') !== rowRef.current) {
			return false;
		}

		return _runRowCommand(command, target, { header, editor, menu, actions: menuActions, setDraftComment });
	} : undefined);

	const rowMenu = header ? undefined : _rowMenuOf(predicateView, label, cardPins, pinScopes, edited, menu, menuActions);
	const removeRow = removeProperty ?? (editor?.isNew && !header ? (): void => _revert(editor, onInsertCancelled) : undefined);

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
			onContextMenu={rowMenu ? menu.openOnContextMenu : undefined}
			{...(valueDrop.onDragOver ? valueDrop : commentMoving.rowDrop)}
		>
			{propertyComment && <CommentLine className="statement-property-comment">{propertyComment}</CommentLine>}
			{rowMenu?.scope && <RowPinBar scope={rowMenu.scope} control={menu} />}
			<span className="row-gutter is-start">
				{rowMenu && _rowHandleOf(rowMenu, reorder)}
				{rowMenu && <RowMenu {...rowMenu} />}
				{header?.kind === 'type' && _chevron(header)}
			</span>
			<div className="statement-cells">
				{header && !folded && _headerPredicate()}
				{!header && (
					<span className={`statement-predicate${_isIriLabel(predicateView, label) ? ' is-iri' : ''}`} {...getResourceTooltipAttributes(predicateView?.term)}>
						{edited && (renameProperty || onlyInferred) ? <PredicateField editor={edited.editor} state={edited.state} label={label} autoFocus={autoFocus} onPredicateTaken={() => setNewValueFocus(true)} inferred={onlyInferred} /> : _predicateText(label, onlyInferred)}
						{wholes.length > 0 && <span className="statement-predicate-count">{wholes.length}</span>}
						<PredicateAnnotations
							annotations={_annotationsOf(literals, edited, namespaces)}
							onOpen={edited ? index => rowRef.current?.querySelector<HTMLElement>(`[data-value-index="${index}"] .literal-field-annotation`)?.click() : undefined}
						/>
					</span>
				)}
				<span className="statement-values">
					{literals.map(entry => <StatementValueCell key={entry.index} {...entry} edited={edited} comment={_commentOf(entry.value, entry.view, entry.index, scope)} scope={scope} {...context} />)}
					{boxed && edited ? _resourceBox(edited, resources, { header: header?.kind, inferred: inferredResources.map(entry => entry.view), scope, wholes: boxedWholes, renderWhole }) : !edited || folded ? _resourcePills(resources, context, scope) : undefined}
					{ownWholes.map(renderWhole)}
					{inferred.length > 0 && _inferredValuesOf(boxed ? inferred.filter(entry => _kindOf(entry.view) !== 'resource') : inferred, context, scope)}
					{header?.kind === 'type' && header.collapsed && _collapsedSummaryOf(header)}
					{header?.kind === 'type' && header.caption && <span className="nested-card-caption">{header.caption}</span>}
				</span>
				{error && <RowError message={error} onDismiss={state?.rejection ? () => editor?.dismissRejection() : undefined} />}
			</div>
			<span className="row-gutter is-end">
				{removeRow && _removeButtonOf(label, editor?.isNew === true, removeRow)}
			</span>
		</div>
	);
}

/**
 * What the header of a collapsed nested card names after its type: the pinned properties of the
 * node with their values, else the other properties of the node.
 * @param header The header.
 * @returns The summary, or nothing when the node has no other properties.
 */
function _collapsedSummaryOf(header: NestedCardHeader): React.JSX.Element | null {
	if (header.pinned && header.pinned.length > 0) {
		return (
			<span className="nested-card-summary is-pinned">
				{header.pinned.map(item => (
					<span key={item.label} className="nested-card-pinned">
						<span className="nested-card-pinned-label">{item.label}</span> {item.text}
					</span>
				))}
			</span>
		);
	}

	return header.summary ? <span className="nested-card-summary">{header.summary}</span> : null;
}

/**
 * The menu of a row: what the row does with its property, where it is edited, and the pin of its
 * predicate, for a predicate other than the type where the resource of its card, or the blank node
 * of its nested card, can pin. A row for a new statement has none, and neither has a row that only
 * reads and pins nothing.
 * @param predicateView The predicate of the row, once it names one.
 * @param label The label of the predicate.
 * @param cardPins The pins of the card.
 * @param pinScopes The settings a property can be pinned in.
 * @param edited The row, where it is edited.
 * @param menu The menu, which the handle of the row opens.
 * @param actions What the menu does with the row.
 * @returns The properties of the menu, or `undefined` where the row has none.
 */
function _rowMenuOf(predicateView: TermData | undefined, label: string, cardPins: PinnedProperties, pinScopes: readonly ScopeKey[], edited: EditedRow | undefined, menu: MenuControl, actions: RowMenuActions): RowMenuProps | undefined {
	const predicate = predicateView?.term;
	const onPin = cardPins.onPin;

	if (predicate?.termType !== 'NamedNode' || edited?.editor.isNew) {
		return undefined;
	}

	const pinnable = onPin !== undefined && _isPinnable(predicate, cardPins);

	// A row that only reads and pins nothing would have a menu of dimmed items only.
	if (!edited && !pinnable) {
		return undefined;
	}

	return {
		label,
		scope: _pinScopeOf(predicateView, cardPins, edited),
		pinScopes,
		onPin: pinnable ? next => onPin(predicate, next) : undefined,
		actions,
		control: menu
	};
}

/**
 * The handle of a row with a menu, which moves the row where it can be moved.
 * @param rowMenu The menu of the row.
 * @param reorder How the row moves, where it takes part.
 * @returns The handle.
 */
function _rowHandleOf(rowMenu: RowMenuProps, reorder: RowReorder | undefined): React.JSX.Element {
	const { label, scope, pinScopes, onPin, actions, control } = rowMenu;

	return (
		<RowHandle
			label={label}
			control={control}
			scope={scope}
			onCyclePin={onPin ? () => onPin(nextPinScopeOf(scope, pinScopes)) : undefined}
			onRemove={actions.onRemove}
			{...reorder?.grip}
		/>
	);
}

/**
 * The × at the end of a row, which removes the property with all its values, or gives up a row for
 * a new statement. Pressing it leaves the focus where it is.
 * @param label The label of the property.
 * @param isNew Whether the row is for a new statement.
 * @param onRemove Removes the row.
 * @returns The button.
 */
function _removeButtonOf(label: string, isNew: boolean, onRemove: () => void): React.JSX.Element {
	return (
		<button
			type="button"
			className="icon-button row-remove"
			tabIndex={-1}
			aria-label={isNew ? 'Remove new statement' : `Remove ${label}`}
			title={isNew ? 'Remove' : 'Remove property'}
			onMouseDown={event => event.preventDefault()}
			onClick={onRemove}
		>
			<vscode-icon name="close" size={14}></vscode-icon>
		</button>
	);
}

/**
 * Who the predicate of a row is pinned for, where the card can pin it: a predicate other than the
 * type, in a row that is not a new statement.
 * @param predicateView The predicate of the row, once it names one.
 * @param cardPins The pins of the card.
 * @param edited The row, where it is edited.
 * @returns The scope of the pin, or `undefined` where the predicate is not pinned.
 */
function _pinScopeOf(predicateView: TermData | undefined, cardPins: PinnedProperties, edited: EditedRow | undefined): ScopeKey | undefined {
	const predicate = predicateView?.term;

	if (predicate?.termType !== 'NamedNode' || edited?.editor.isNew || !_isPinnable(predicate, cardPins)) {
		return undefined;
	}

	return cardPins.pins.find(pin => pin.predicate.equals(predicate))?.scope;
}

/**
 * Whether the card can pin a predicate: any but the type, where the card pins at all.
 * @param predicate The predicate.
 * @param cardPins The pins of the card.
 * @returns `true` where it can.
 */
function _isPinnable(predicate: NamedNode, cardPins: PinnedProperties): boolean {
	return cardPins.onPin !== undefined && predicate.value !== RDF.type;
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
	 * The ⋮ menu of the row.
	 */
	menu: MenuControl;

	/**
	 * What the row does with its property.
	 */
	actions: RowMenuActions;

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
	const { header, editor, menu, actions, setDraftComment } = context;

	switch (command) {
		case 'insertPropertyAbove':
		case 'insertPropertyBelow':
		case 'insertPropertyAfterField':
			actions.onInsert?.(command === 'insertPropertyAbove' && header === undefined ? 'above' : 'below');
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
		case 'openMenu':
			if (header === undefined && !editor?.isNew) {
				menu.openAtButton();
			}

			return header === undefined;
		case 'collapseCard':
		case 'expandCard':
			if (header?.kind === 'type' && header.collapsed !== (command === 'collapseCard')) {
				header.onToggle();
			}

			return header?.kind === 'type';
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
 * The IRI of the predicate of a row, which a pinned field of a collapsed card finds the row by.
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
	const input = row?.querySelector<HTMLTextAreaElement>(`:scope > .statement-cells > .statement-values > .statement-value > .literal-field[data-value-index="${index}"] .literal-field-input`);

	if (!input) {
		return false;
	}

	const position = Math.min(caret ?? input.value.length, input.value.length);

	input.focus();
	input.setSelectionRange(position, position);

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
 * it.
 * @returns The predicate cell.
 */
function _headerPredicate(): React.JSX.Element {
	return <span className="statement-predicate" tabIndex={-1} {...getResourceTooltipAttributes(RdfDataFactory.namedNode(RDF.type))}>type</span>;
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
 * @param options The kind of header the row is, the resources the reasoner infers, which stand
 * after the others, where the comments of the values are written, and the blank nodes the box
 * holds with how each is rendered.
 * @returns The box.
 */
function _resourceBox(edited: EditedRow, resources: readonly ShownValue[], options: { header?: RowHeader['kind']; inferred: readonly TermData[]; scope: CommentScope; wholes: readonly ShownValue[]; renderWhole: (entry: ShownValue) => ReactNode }): React.JSX.Element {
	const { header, inferred, scope, wholes, renderWhole } = options;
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
 * Edit a resource value in place, as a double click on its pill does: its text goes into the input,
 * where it stood.
 * @param edited The row.
 * @param entry The value.
 */
function _editInPlace(edited: EditedRow, entry: ShownValue): void {
	if (entry.view.term.termType === 'NamedNode') {
		edited.editor.editValue(entry.index, edited.services.reader.writeResource(entry.view.term));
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
			<span className="value-pills">
				{resources.map(({ value, view, index }) => {
					const comment = _commentOf(value, view, index, scope);
					const pill = <TermValue key={index} view={view} {...context} />;

					// A pill with a comment takes a line of its own, under its comment.
					return comment ? <span key={index} className="value-pill-line">{comment}{pill}</span> : pill;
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
 * @returns The values.
 */
function _inferredValuesOf(inferred: readonly ShownValue[], context: StatementRowContext, scope: CommentScope): React.JSX.Element {
	const cellOf = (entry: ShownValue): React.JSX.Element => <StatementValueCell key={entry.index} {...entry} comment={_commentOf(entry.value, entry.view, entry.index, scope)} scope={scope} {...context} />;
	const resources = inferred.filter(entry => _kindOf(entry.view) === 'resource');

	return (
		<span className="statement-inferred-values">
			{inferred.filter(entry => _kindOf(entry.view) === 'literal').map(cellOf)}
			{resources.length > 0 && (
				<span className="statement-value">
					<span className="value-pills">
						{resources.map(({ view, index }) => <ValuePill key={index} view={view} />)}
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
