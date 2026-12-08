import { CommentFormBlock } from '../state/form-block';
import { getCommentTarget } from '../state/comment-editor';
import { CommentMoves } from '../hooks/use-block-places';
import { CommentField } from './comment-field';

/**
 * Properties of the {@link CommentBlock} component.
 */
export interface CommentBlockProps extends CommentMoves {
	/**
	 * The comment and where it is written.
	 */
	block: CommentFormBlock;

	/**
	 * The document version the comment belongs to.
	 */
	version: number;

	/**
	 * Moves the focus on from the comment once it is removed or Shift+Enter finished it.
	 */
	onGoOn?: () => void;
}

/**
 * A comment written between the resources of the document, as prose on the page: rendered from its
 * Markdown, its text on the edge of the text of the cards, edited in place, moved and removed where
 * the form can write the document.
 * @param props The comment and what it does.
 * @returns The block.
 */
export function CommentBlock({ block, version, onMoveUp, onMoveDown, onGoOn }: CommentBlockProps): React.JSX.Element {
	return (
		<div className="comment-block">
			<CommentField
				className="comment-block-text"
				label="Comment"
				lines={block.lines}
				target={getCommentTarget(block.anchor)}
				subject={block.subject}
				card={block.subject}
				version={version}
				onMoveUp={onMoveUp}
				onMoveDown={onMoveDown}
				onGoOn={onGoOn}
				standalone
			/>
		</div>
	);
}
