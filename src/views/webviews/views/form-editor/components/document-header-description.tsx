import { MouseEvent, useRef, useState } from 'react';
import { useOverflowing } from '../hooks/use-overflowing';
import { useFormEditorContext } from '../state/form-editor-context';
import { HighlightedText } from './highlighted-text';

/**
 * Properties of the {@link DocumentHeaderDescription} component.
 */
export interface DocumentHeaderDescriptionProps {
	/**
	 * The description of the resource describing the document.
	 */
	description: string;
}

/**
 * The description of the document as text in the header, cut after the lines the header allows.
 * While it is cut, or shown whole, Show more and Show less under it show it whole and cut it again.
 * It is a summary: the description is edited in the metadata of the document settings.
 * @param props The description.
 * @returns The description, with Show more under it while it is cut.
 */
export function DocumentHeaderDescription({ description }: DocumentHeaderDescriptionProps): React.JSX.Element {
	const { filterText } = useFormEditorContext();
	const textRef = useRef<HTMLDivElement>(null);
	const [whole, setWhole] = useState(false);
	const cut = useOverflowing(textRef, description);

	const toggleWhole = (event: MouseEvent<HTMLButtonElement>): void => {
		event.stopPropagation();
		setWhole(current => !current);
	};

	return (
		<div className="document-header-description">
			<div ref={textRef} className={`document-header-description-text${whole ? ' is-whole' : ''}`}>
				<HighlightedText text={description} query={filterText} />
			</div>
			{(cut || whole) && (
				<div className="document-header-description-more">
					<button type="button" className="add-link" aria-expanded={whole} onClick={toggleWhole} onKeyDown={event => event.stopPropagation()}>
						{whole ? 'Show less' : 'Show more'}
					</button>
				</div>
			)}
		</div>
	);
}
