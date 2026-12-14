import { MouseEvent, useLayoutEffect, useRef } from 'react';
import { ManchesterExpressionData } from '../form-editor-model';
import { handleDefinitionMouseDown } from '../hooks/use-value-text-editor';
import { useIriNavigation } from '../hooks/use-iri-navigation';
import { useFormEditorContext } from '../state/form-editor-context';
import { getInferredTextContent, getValueTextContent, getValueTextSignature } from '../state/value-text';
import { renderValueText } from './value-text-editable';

/**
 * Properties of the {@link ValueText} component.
 */
export interface ValueTextProps {
	/**
	 * The text of each value, in order.
	 */
	values: readonly ManchesterExpressionData[];

	/**
	 * The values the reasoner infers, after those of the text.
	 */
	inferred?: readonly ManchesterExpressionData[];

	/**
	 * A class that tells the text apart, as that of inferred values.
	 */
	className?: string;

	/**
	 * Whether a click on a name follows it, as in a row that only reads; in an edited row only the
	 * modifier of Go to Definition does.
	 */
	links?: boolean;
}

/**
 * The values of a row that are resources or expressions as a text that only reads, shown as the
 * editor of an edited row shows them: in the Manchester syntax, separated by commas, on one line or
 * each value on a line of its own once one is an expression, the names of resources in the colour
 * of links. The values the reasoner infers follow on the same line where both are on one line, and
 * on a line of their own otherwise. Where it has links, a click on a name follows it, as a link does: to its card where the
 * document describes the resource, out of the editor otherwise; a click with the modifier of Go to
 * Definition goes to its definition.
 * @param props The values.
 * @returns The text.
 */
export function ValueText({ values, inferred = [], className, links = true }: ValueTextProps): React.JSX.Element {
	const { definitionModifier, onGoToDefinition } = useFormEditorContext();
	const navigate = useIriNavigation();
	const rootRef = useRef<HTMLDivElement>(null);
	const content = getValueTextContent(values);
	const following = getInferredTextContent(content, inferred);
	const signature = getValueTextSignature(content, following);

	useLayoutEffect(() => {
		if (rootRef.current) {
			renderValueText(rootRef.current, content.text, content.tokens, [], following);
		}
		// The text is told by its signature, which changes whenever what is shown does.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [signature]);

	return (
		<>
			<div
				ref={rootRef}
				className={`value-text${content.rows ? ' is-rows' : ''}${links ? ' has-links' : ''}${className ? ` ${className}` : ''}`}
				onMouseDown={event => handleDefinitionMouseDown(event, definitionModifier, onGoToDefinition)}
				onClick={links ? event => _followName(event, navigate) : undefined}
			/>
			{inferred.length > 0 && !following && <ValueText className="is-inferred" links={links} values={inferred} />}
		</>
	);
}

/**
 * Follow the name of a resource a plain click landed on, as a link is followed.
 * @param event The click.
 * @param navigate Follows an IRI.
 */
function _followName(event: MouseEvent<HTMLElement>, navigate: (iri: string) => void): void {
	const name = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-iri]') : null;

	if (name?.dataset.iri && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
		navigate(name.dataset.iri);
	}
}
