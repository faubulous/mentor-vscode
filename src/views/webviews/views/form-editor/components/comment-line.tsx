import { ReactNode } from 'react';

/**
 * Properties of the {@link CommentLine} component.
 */
export interface CommentLineProps {
	/**
	 * The class name that places the comment, besides its own.
	 */
	className?: string;

	/**
	 * The comment.
	 */
	children: ReactNode;
}

/**
 * A comment that stands on its own above a row or at the end of a card: the comment at the text
 * edge, across the columns of the rows, leaving the gutter before it free for the guide of the card.
 * @param props The comment.
 * @returns The line.
 */
export function CommentLine({ className, children }: CommentLineProps): React.JSX.Element {
	return (
		<div className={`comment-line${className ? ` ${className}` : ''}`}>
			<div className="comment-line-body">{children}</div>
		</div>
	);
}
