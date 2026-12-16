import { BlankNode, NamedNode } from '@rdfjs/types';
import { ReactNode, useEffect, useRef } from 'react';
import { termToString } from 'rdf-string';
import { NestedResourceData, ResourceCardBodyData } from '../form-editor-model';
import { useMenu } from '../hooks/use-menu';
import { useFormEditorCommand } from '../hooks/use-form-editor-command';
import { FormEditorCommand } from '../form-editor-command';
import { NestedCollapse, useNestedCollapse } from '../hooks/use-nested-collapse';
import { useNestedCardKeys } from '../hooks/use-nested-card-keys';
import { NestedCollapseScope, useNestedCollapseScope } from '../hooks/use-nested-collapse-scope';
import { useResourceCardBody } from '../hooks/use-resource-card-body';
import { IResourceDataService } from '../services/resource-data-service.interface';
import { getContextMenuGroups } from '../state/context-menu-commands';
import { ContextMenuActions, ContextMenuTarget } from '../state/context-menu-target';
import { DragHandle } from '../state/drag-handle';
import { NestedCardsCollapseContext, holdsNestedCard } from '../state/nested-cards-collapse-context';
import { Menu } from './menu';
import { NestedCardTitleBar } from './nested-card-title-bar';
import { NestedResourcePlaceholder } from './nested-resource-placeholder';
import { StatementList } from './statement-list';
import { CommentField } from './comment-field';
import { getCommentTarget } from '../state/comment-editor';
import { useFormEditorContext, useKeyLabels } from '../state/form-editor-context';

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
	 * Drag the node among the values of its row by the title bar of its card; absent where the node
	 * does not move so.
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
 * The expander of a nested card, in its own title bar.
 */
const EXPANDER_SELECTOR = ':scope > .nested-card-title-bar > .nested-card-chevron';

/**
 * A blank node among the values that refer to it, as a nested card: a shaded box led by a title bar
 * built as that of a card of the list, the type of the node as the icon of its kind, the id of the
 * node and the expander at its end. It appears collapsed, except for a blank node the form created,
 * whose card opens on its placeholder rows. Collapsed, the card is its title bar; open, the comment written
 * at the head of the node follows the title bar, edited in place, and then the rows of the node,
 * the row of its types first. A click on the title bar opens or closes the card and puts the focus
 * on its expander, so the keyboard can take over from there. Beyond the nesting limit it is a
 * placeholder that scrolls to the node. A right-click on the card, except in a text field, and
 * Shift+F10 on its expander open its context menu, which folds the card and the cards in it, and
 * copies, cuts and removes the node where its row allows.
 * @param props The blank node and where it stands.
 * @returns The card, or nothing for a node that holds this card already.
 */
export function NestedResourceCard({ nested, dataService, depth, visited, actions }: NestedResourceCardProps): React.JSX.Element | null {
	const keyLabels = useKeyLabels();
	const { cardBody, stale } = useResourceCardBody(dataService, nested.term);
	const menu = useMenu();
	const cardRef = useRef<HTMLDivElement>(null);
	const { editing } = useFormEditorContext();
	const collapse = useNestedCollapse(true, editing?.createdResources.has(nested.term) === true);
	const scope = useNestedCollapseScope();
	const runFoldCommand = useNestedCardKeys(cardRef, collapse);
	const cardHeader = dataService.getCardHeader?.(nested.term);

	// The keys that fold the card act from anywhere in it. Remove removes the node, Add comment above
	// opens the comment above it, the moves move it among the values of its row and Open menu opens
	// its menu under its expander, while the focus is in the title bar of the card or in no row of
	// it; a row acts on itself.
	useFormEditorCommand(cardRef, (command, target) => {
		if (runFoldCommand(command, target)) {
			return true;
		}

		if (!_isOwnTitleBar(target, cardRef.current)) {
			return false;
		}

		if (command === 'openMenu') {
			menu.openAtButton();

			return true;
		}

		return actions !== undefined && _runNodeCommand(command, target, actions);
	});

	// A blank node the form created offers its placeholder rows until its card is collapsed.
	useEffect(() => {
		if (collapse.value) {
			editing?.createdResources.forget(nested.term);
		}
	}, [collapse.value, editing, nested.term]);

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

	const toggle = (): void => {
		cardRef.current?.querySelector<HTMLElement>(EXPANDER_SELECTOR)?.focus();
		collapse.toggle();
	};

	const open = !collapse.value && cardBody !== undefined;
	const caption = open ? _captionOf(cardBody.leadingComments, { nested, visited, version: dataService.version }) : undefined;

	return (
		<div ref={cardRef} className={`resource-card is-nested${open ? ' is-open' : ''}`} data-resource-id={termToString(nested.term)} onContextMenu={cardBody ? menu.openOnContextMenu : undefined}>
			<NestedCardTitleBar term={nested.term} cardHeader={cardHeader} expanded={!collapse.value} onToggle={toggle} expanderRef={menu.buttonRef} drag={actions?.drag} />
			{!collapse.value && !cardBody && <div className="resource-form-loading">Loading…</div>}
			{caption && <div className="nested-card-caption">{caption}</div>}
			{open && (
				<NestedCardsCollapseContext.Provider value={scope.value}>
					<StatementList cardBody={cardBody} dataService={dataService} depth={depth} visited={[...visited, nested.term]} />
				</NestedCardsCollapseContext.Provider>
			)}
			{cardBody && <Menu control={menu} label="Actions for the node" groups={getContextMenuGroups(_menuTargetOf(cardBody, collapse, scope, actions), keyLabels)} />}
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
 * The caption of an open nested card, under its title bar: the comment written at the head of the
 * node, before its first statement. The comment written above the value that refers to the node
 * stands above the card, as the comments of other values do.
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
 * Indicate whether the target of an event in a nested card is in the title bar of that card, or in
 * no row of it, rather than in one of its rows or in a card nested in it.
 * @param target The target of the event.
 * @param card The nested card.
 * @returns `true` when the card itself is meant.
 */
function _isOwnTitleBar(target: Element, card: Element | null): boolean {
	if (!card || target.closest('.resource-card.is-nested') !== card) {
		return false;
	}

	const row = target.closest('.statement-line');

	return !row || !card.contains(row);
}
