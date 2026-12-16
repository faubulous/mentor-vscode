import { BlankNode, NamedNode } from '@rdfjs/types';
import { MouseEvent, ReactNode, useEffect, useRef } from 'react';
import { termToString } from 'rdf-string';
import { NestedResourceData, ResourceCardBodyData } from '../form-editor-model';
import { useMenu } from '../hooks/use-menu';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { FormEditorCommand } from '../form-editor-command';
import { NestedCollapse, useNestedCollapse } from '../hooks/use-nested-collapse';
import { NestedCollapseScope, useNestedCollapseScope } from '../hooks/use-nested-collapse-scope';
import { useResourceCardBody } from '../hooks/use-resource-card-body';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { ContextMenuActions, ContextMenuTarget } from '../state/context-menu-target';
import { DragHandle } from '../state/drag-handle';
import { NestedCardsCollapseContext, holdsNestedCard } from '../state/nested-cards-collapse-context';
import { Menu } from './menu';
import { NestedResourcePlaceholder } from './nested-resource-placeholder';
import { StatementList } from './statement-list';
import { CommentField } from './comment-field';
import { getCommentTarget } from '../state/comment-editor';
import { useKeyLabels } from '../state/form-editor-context';

/**
 * The nesting depth beyond which blank nodes stop being rendered in place as cards, so that a
 * deeply nested structure cannot expand without bound.
 */
const MAX_NESTING_DEPTH = 3;

/**
 * What the row holding the nested card of a blank node does with the node: the commands of the
 * menu of the card, and the comment and the moves its keys ask for.
 */
export interface NestedCardActions extends Pick<ContextMenuActions, 'revealInEditor' | 'cut' | 'copy' | 'remove' | 'moveUp' | 'moveDown'> {
	/**
	 * Open the comment above the node, empty where it has none, as Ctrl+/ in its header does.
	 */
	onComment?: () => void;

	/**
	 * Drag the node among the values of its row by the type label of its card, or by the line of its
	 * type while the card is collapsed; absent where the node does not move so.
	 */
	drag?: DragHandle;
}

/**
 * Properties of the {@link NestedResourceCard} component.
 */
export interface NestedResourceCardProps {
	/**
	 * The blank node.
	 */
	nested: NestedResourceData;

	/**
	 * Supplies the statements of the node.
	 */
	dataService: IResourceDataService;

	/**
	 * The nesting depth of this card: one for a blank node of a top-level card.
	 */
	depth: number;

	/**
	 * The resources that hold this card, which guard against cycles.
	 */
	visited: readonly (NamedNode | BlankNode)[];

	/**
	 * What the row holding the card does with the node, which the menu of the card and its keys
	 * offer; absent where the row only reads.
	 */
	actions?: NestedCardActions;
}

/**
 * The elements of a collapsed nested card a click acts on itself, rather than opening the card: its
 * chevron, the comment of its caption and its menu.
 */
const OWN_CLICK_SELECTOR = '.nested-card-chevron, .comment-field, .form-menu';

/**
 * A blank node rendered below the value that refers to it, as a nested card led by its type, with
 * the comment written at the head of the node as the caption of its header, edited in place. It has
 * no shade and no box: collapsed, it is the one line of its chevron and its type, which a click
 * anywhere opens; open, its rows start on the line of its chevron, and the gutter under the
 * chevron, its rail included, closes it. Opening or closing it puts the focus on its chevron, so
 * the keyboard can take over from there. Beyond the nesting limit it is a placeholder that scrolls
 * to the node. A right-click on the card, except in a text field, and Shift+F10 in its header open
 * its context menu, which folds the card and the cards in it, and copies, cuts and removes the node
 * where its row allows.
 * @param props The blank node and where it stands.
 * @returns The card, or nothing for a node that holds this card already.
 */
export function NestedResourceCard({ nested, dataService, depth, visited, actions }: NestedResourceCardProps): React.JSX.Element | null {
	const keyLabels = useKeyLabels();
	const { cardBody, stale } = useResourceCardBody(dataService, nested.term);
	const menu = useMenu();
	const cardRef = useRef<HTMLDivElement>(null);
	const collapse = useNestedCollapse(true);
	const scope = useNestedCollapseScope();

	// Remove removes the node, Add comment above opens the comment above it, the moves move it among
	// the values of its row and Open menu opens its menu, while the focus is in the header of its
	// card or in no row of it; a row acts on itself.
	useFormEditorCommand(cardRef, (command, target) => {
		if (!_isOwnHeader(target, cardRef.current)) {
			return false;
		}

		if (command === 'openMenu') {
			menu.openBelow(target);

			return true;
		}

		return actions !== undefined && _runNodeCommand(command, target, actions);
	});

	// The node is asked for when nothing is known of it, and again after the document changed.
	useEffect(() => {
		if (!cardBody || stale) {
			dataService.request([nested.term]);
		}
	}, [cardBody, stale, dataService, nested.term]);

	if (visited.some(resource => resource.equals(nested.term))) {
		return null;
	}

	if (depth > MAX_NESTING_DEPTH) {
		return <NestedResourcePlaceholder nested={nested} />;
	}

	if (!cardBody) {
		return <div className="resource-card is-nested" data-resource-id={termToString(nested.term)}><div className="resource-form-loading">Loading…</div></div>;
	}

	const toggle = (): void => {
		_chevronOf(cardRef.current)?.focus();
		collapse.toggle();
	};

	// A click anywhere on the line of a collapsed card opens it, a link to its type included.
	const handleFoldedClick = (event: MouseEvent<HTMLDivElement>): void => {
		if (event.target instanceof Element && event.target.closest(OWN_CLICK_SELECTOR)) {
			return;
		}

		event.preventDefault();
		event.stopPropagation();
		toggle();
	};

	return (
		<div ref={cardRef} className={`resource-card is-nested${collapse.value ? '' : ' is-open'}`} data-resource-id={termToString(nested.term)} onContextMenu={menu.openOnContextMenu} onClickCapture={collapse.value ? handleFoldedClick : undefined}>
			{!collapse.value && <span className="nested-card-gutter" aria-hidden="true" onClick={toggle} />}
			<NestedCardsCollapseContext.Provider value={scope.value}>
				<StatementList cardBody={cardBody} dataService={dataService} depth={depth} visited={[...visited, nested.term]} collapse={collapse} caption={_captionOf(cardBody.leadingComments, { nested, visited, version: dataService.version })} headerDrag={actions?.drag} />
			</NestedCardsCollapseContext.Provider>
			<Menu control={menu} label="Actions for the node" groups={getContextMenuGroups(_menuTargetOf(cardBody, collapse, scope, actions), keyLabels)} />
		</div>
	);
}

/**
 * The target of the menu of a nested card: Expand or Collapse, Expand All and Collapse All where it
 * is expanded and holds nested cards, and what its row does with the node. A nested card is moved
 * by its keys and by dragging its type label, not from its menu.
 * @param cardBody The statements of the node.
 * @param collapse Whether the card is collapsed, and what toggles it.
 * @param scope What the nested cards inside it are asked.
 * @param actions What the row does with the node, where it is edited.
 * @returns The target.
 */
function _menuTargetOf(cardBody: ResourceCardBodyData, collapse: NestedCollapse, scope: NestedCollapseScope, actions: NestedCardActions | undefined): ContextMenuTarget {
	const holdsCards = !collapse.value && cardBody.predicates.some(property => property.values.some(holdsNestedCard));

	return {
		kind: 'nestedCard',
		expanded: !collapse.value,
		actions: {
			revealInEditor: actions?.revealInEditor,
			toggle: collapse.toggle,
			expandAll: holdsCards ? () => scope.collapseAll(false) : undefined,
			collapseAll: holdsCards ? () => scope.collapseAll(true) : undefined,
			cut: actions?.cut,
			copy: actions?.copy,
			remove: actions?.remove
		}
	};
}

/**
 * Act on a command run in the header of a nested card: remove, comment on and move the node.
 * @param command The command.
 * @param target The element that had the focus.
 * @param actions What the row does with the node.
 * @returns Whether the card acted on the command.
 */
function _runNodeCommand(command: FormEditorCommand, target: Element, actions: NestedCardActions): boolean {
	switch (command) {
		case 'remove':
			actions.remove?.();
			return actions.remove !== undefined;
		case 'insertCommentAbove':
			if (!actions.onComment || target.closest('.comment-field')) {
				return false;
			}

			actions.onComment();
			return true;
		case 'moveUp':
			actions.moveUp?.();
			return true;
		case 'moveDown':
			actions.moveDown?.();
			return true;
		default:
			return false;
	}
}

/**
 * The caption of the header of a nested card: the comment written at the head of the node, before
 * its first statement. The comment written above the value that refers to the node stands above
 * the card, as the comments of other values do.
 * @param nodeComments The comment lines at the head of the node.
 * @param where The node, the resources holding its card and the document version.
 * @returns The caption, or `undefined` where there is no comment.
 */
function _captionOf(nodeComments: string[] | undefined, where: { nested: NestedResourceData; visited: readonly (NamedNode | BlankNode)[]; version: number }): ReactNode {
	const { nested, visited, version } = where;

	return nodeComments
		? <CommentField className="nested-card-caption-text" label="Comment on the node" lines={nodeComments} target={getCommentTarget({ kind: 'node', subject: nested.term })} subject={nested.term} card={visited[0] ?? nested.term} version={version} />
		: undefined;
}


/**
 * The chevron of a nested card, in the header of its own list of statements.
 * @param card The nested card.
 * @returns The chevron, or `null` where it has none.
 */
function _chevronOf(card: Element | null): HTMLElement | null {
	return card?.querySelector<HTMLElement>(':scope > .statement-list > .statement-line.is-card-header .nested-card-chevron') ?? null;
}

/**
 * Indicate whether the target of an event in a nested card is in the header of that card, or in no
 * row of it, rather than in one of its rows or in a card nested in it.
 * @param target The target of the event.
 * @param card The nested card.
 * @returns `true` when the card itself is meant.
 */
function _isOwnHeader(target: Element, card: Element | null): boolean {
	if (!card || target.closest('.resource-card.is-nested') !== card) {
		return false;
	}

	const row = target.closest('.statement-line');

	return !row || !card.contains(row) || row.classList.contains('is-card-header');
}
