import { ResourceCardHeaderData, ResourcePillData, TermData } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';
import { ValuePill } from './value-pill';

/**
 * Properties of the {@link ResourceCardTypes} component.
 */
export interface ResourceCardTypesProps {
	/**
	 * The resource.
	 */
	cardHeader: ResourceCardHeaderData;
}

/**
 * The types of a resource as the list knows them, as the title bar of a collapsed card and the
 * compact card of a tooltip name them: pills that only read, those the reasoner infers in italics
 * after the others, where the form shows what is inferred; for a resource of no type, the icon of
 * its kind alone in a chip.
 * @param props The resource.
 * @returns The types.
 */
export function ResourceCardTypes({ cardHeader }: ResourceCardTypesProps): React.JSX.Element {
	const { showInferred = true } = useFormEditorContext();
	const asserted = cardHeader.types ?? [];
	const inferred = showInferred ? (cardHeader.inferredTypes ?? []).filter(type => !asserted.some(other => other.subject.equals(type.subject))) : [];

	if (asserted.length === 0 && inferred.length === 0) {
		return (
			<span className="resource-card-types">
				<span className="value-pill resource-card-kind-chip">
					<span className={`value-ring${cardHeader.iconName ? '' : ' is-new'}`} data-icon={cardHeader.iconName} aria-hidden="true"></span>
				</span>
			</span>
		);
	}

	return (
		<span className="resource-card-types" role="group" aria-label="Types">
			{[...asserted, ...inferred.map(type => ({ ...type, inferred: true }))].map(type => <ValuePill key={type.subject.value} view={_viewOf(type)} />)}
		</span>
	);
}

/**
 * The view a pill shows a type with.
 * @param type The type.
 * @returns The view.
 */
function _viewOf(type: ResourcePillData & { inferred?: boolean }): TermData {
	return { term: type.subject, label: type.label, prefixedName: type.prefixedName, iconName: type.iconName, editable: false, inferred: type.inferred };
}
