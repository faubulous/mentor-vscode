import { BlankNode, NamedNode } from '@rdfjs/types';
import { EditOperation } from '@src/services/editing/edit-operation';
import { EditProblem } from '@src/services/editing/edit-problem';
import { EditOutcome } from '../services/editing-host-service.interface';
import { EditWriter } from './edit-writer';

/**
 * Writes operations that are complete as they are asked for, such as a move of a resource, once:
 * handed to the editing controller, it is sent in turn with the writes of the rows.
 */
export class OperationWriter implements EditWriter {
	private _sending = false;

	private _written = false;

	private _rejection?: EditProblem;

	/**
	 * Create the writer of the operations.
	 * @param subject The resource the operations are about.
	 * @param version The document version the operations were made for.
	 * @param _operations The operations.
	 * @param _onSettle Takes the answer of the host, such as to show why it did not write them.
	 */
	constructor(
		readonly subject: NamedNode | BlankNode,
		readonly version: number,
		private readonly _operations: EditOperation[],
		private readonly _onSettle?: (outcome: EditOutcome) => void
	) { }

	/**
	 * The card the operations are about.
	 * @returns The resource.
	 */
	get card(): NamedNode | BlankNode {
		return this.subject;
	}

	/**
	 * Whether the operations are not written yet.
	 * @returns `true` until the host answered.
	 */
	get busy(): boolean {
		return !this._written && this._rejection === undefined;
	}

	/**
	 * Whether the writer can hand over its operations.
	 * @returns `true` while they are not being sent.
	 */
	get ready(): boolean {
		return !this._sending;
	}

	/**
	 * Whether the operations wait to be sent.
	 * @returns `true` until they are sent.
	 */
	get wantsToWrite(): boolean {
		return !this._sending && !this._written && this._rejection === undefined;
	}

	/**
	 * Why the host did not write the operations, if it did not.
	 * @returns The problem.
	 */
	get rejection(): EditProblem | undefined {
		return this._rejection;
	}

	/**
	 * Hand over the operations to send, once.
	 * @returns The operations, or `undefined` once they were handed over.
	 */
	takeEdit(): EditOperation[] | undefined {
		if (!this.wantsToWrite) {
			return undefined;
		}

		this._sending = true;

		return this._operations;
	}

	/**
	 * Take the answer of the host.
	 * @param outcome Whether the operations were written, or why not.
	 */
	settle(outcome: EditOutcome): void {
		this._sending = false;

		if (outcome.ok) {
			this._written = true;
		} else {
			this._rejection = outcome.problem;
		}

		this._onSettle?.(outcome);
	}
}
