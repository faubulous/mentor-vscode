import { NamedNode } from '@rdfjs/types';
import { FocusEvent, KeyboardEvent, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ResourceCardBodyData, ResourceOptionData } from '../form-editor-model';
import { useStatementServices } from '../hooks/use-statement-services';
import { useFormEditorContext } from '../state/form-editor-context';
import { NewResourcePosition, NewResourceWriter } from '../state/new-resource-writer';
import { getEditProblemMessage } from './edit-problem-message';
import { ResourceValues } from './resource-values';
import { RowError } from './row-error';

/**
 * Properties of the {@link NewResourceBody} component.
 */
export interface NewResourceBodyProps {
	/**
	 * The IRI the new resource stands under until it is named.
	 */
	subject: NamedNode;

	/**
	 * Where the resource is described.
	 */
	position: NewResourcePosition;

	/**
	 * The document version the position belongs to.
	 */
	version: number;

	/**
	 * Called when the new resource goes: once it is written, or when its body is left or given up
	 * without a type.
	 * @param written Whether the document describes the resource now.
	 */
	onDone: (written: boolean) => void;
}

/**
 * The body of a resource being added, in its card or in the header of the form: its type field
 * with the focus. Nothing is written until a type is chosen; then the resource is described with
 * that type where it goes, and its own card takes the place of the new one. Leaving the body
 * without a type, or Escape, gives it up.
 * @param props The new resource and where it goes.
 * @returns The body.
 */
export function NewResourceBody({ subject, position, version, onDone }: NewResourceBodyProps): React.JSX.Element | null {
	const { editing } = useFormEditorContext();
	const cardBody = useMemo<ResourceCardBodyData>(() => ({ subject, predicates: [] }), [subject]);
	const services = useStatementServices(cardBody, true);
	const [text, setText] = useState('');
	// The writer is kept for the resource the card was opened for, at the place it was opened at.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const writer = useMemo(() => editing ? new NewResourceWriter(editing, subject, position, version) : undefined, [editing, subject]);
	const subscribe = useCallback((listener: () => void) => writer?.subscribe(listener) ?? (() => undefined), [writer]);

	useSyncExternalStore(subscribe, () => writer?.written);
	useSyncExternalStore(subscribe, () => writer?.rejection);

	const written = writer?.written === true;

	useEffect(() => {
		if (written) {
			onDone(true);
		}
	}, [written, onDone]);

	if (!writer || !services) {
		return null;
	}

	const handlePick = (option: ResourceOptionData): void => {
		setText('');
		writer.write(option.subject, option.missingPrefix);
	};

	const handleCreate = (): void => {
		const reading = services.reader.readIri(text);

		if (reading.term) {
			setText('');
			writer.write(reading.term);
		}
	};

	const handleBlur = (event: FocusEvent<HTMLElement>): void => {
		const next = event.relatedTarget;

		if (!writer.busy && !(next instanceof Node && event.currentTarget.contains(next))) {
			onDone(false);
		}
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
		if (event.key === 'Escape' && !writer.busy) {
			event.preventDefault();
			event.stopPropagation();
			onDone(false);
		}
	};

	return (
		<div className="resource-card-body" onBlur={handleBlur} onKeyDown={handleKeyDown}>
			<div className="statement-list is-editable">
				<div className="statement-line is-editable is-resource-row" role="group" aria-label="Type">
					<span className="row-gutter is-start"></span>
					<div className="statement-cells">
						<span className="statement-predicate">a</span>
						<span className="statement-values">
							<span className="statement-value is-adder">
								<ResourceValues
									resources={[]}
									targetType="class"
									pendingText={text}
									placeholder="Choose type"
									onPendingInput={setText}
									onPick={handlePick}
									onCreate={handleCreate}
									onRemove={() => undefined}
									autoFocus
								/>
							</span>
						</span>
						{writer.rejection && <RowError message={getEditProblemMessage(writer.rejection)} />}
					</div>
					<span className="row-gutter is-end"></span>
				</div>
			</div>
		</div>
	);
}
