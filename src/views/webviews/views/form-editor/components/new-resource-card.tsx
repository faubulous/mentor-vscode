import { useFormEditorContext } from '../state/form-editor-context';
import { getPrefixedNameIn } from './datatype-labels';
import { NewResourceBody, NewResourceBodyProps } from './new-resource-body';

/**
 * The card of a resource being added at an insert gap between the cards: its type field with the
 * focus, and its IRI under it. Nothing is written until a type is chosen; then the resource is
 * described with that type where the gap stands, and its own card takes the place of this one.
 * Leaving the card without a type, or Escape, gives it up.
 * @param props The new resource and where it goes.
 * @returns The card.
 */
export function NewResourceCard(props: NewResourceBodyProps): React.JSX.Element {
	const { namespaces } = useFormEditorContext();
	const subject = props.subject;
	const label = getPrefixedNameIn(namespaces)(subject) ?? `<${subject.value}>`;

	return (
		<article className="resource-card is-expanded is-new-resource" aria-label="New resource">
			<NewResourceBody {...props} />
			<div className="resource-card-footer is-expanded">
				<span className="resource-card-iri" title={subject.value}>
					<span className="resource-card-iri-text"><bdi dir="ltr">{label}</bdi></span>
				</span>
			</div>
		</article>
	);
}
