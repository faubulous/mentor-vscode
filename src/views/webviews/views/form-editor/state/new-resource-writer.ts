import { NamedNode } from '@rdfjs/types';
import { EditOperation } from '@src/services/editing/edit-operation';
import { EditProblem } from '@src/services/editing/edit-problem';
import { ResourceOptionData } from '../form-editor-model';
import { EditOutcome } from '../services/editing-host-service.interface';
import { IEditingController } from './editing-controller.interface';
import { EditWriter } from './edit-writer';

/**
 * Where a new resource is described, before which resource of the document; at its end when absent.
 */
export type NewResourcePosition = Extract<EditOperation, { op: 'addResource' }>['before'];

/**
 * Writes a new resource once its first type is chosen: the resource with that type, where the
 * insert gap it was asked for at stands, and the prefix the type is written with where the
 * document declares none for its namespace.
 */
export class NewResourceWriter implements EditWriter {
	private readonly _listeners = new Set<() => void>();

	private _type?: NamedNode;

	private _missingPrefix?: ResourceOptionData['missingPrefix'];

	private _sending = false;

	private _written = false;

	private _rejection?: EditProblem;

	/**
	 * Create the writer of a new resource.
	 * @param _editing Writes the resource.
	 * @param subject The IRI the resource is described under.
	 * @param _position Where it is described.
	 * @param version The document version the position belongs to.
	 */
	constructor(private readonly _editing: IEditingController, readonly subject: NamedNode, private readonly _position: NewResourcePosition, readonly version: number) { }

	get card(): NamedNode {
		return this.subject;
	}

	get busy(): boolean {
		return this.wantsToWrite || this._sending;
	}

	get ready(): boolean {
		return !this._sending;
	}

	get wantsToWrite(): boolean {
		return this._type !== undefined && !this._sending && !this._written;
	}

	/**
	 * Whether the document describes the resource now.
	 */
	get written(): boolean {
		return this._written;
	}

	/**
	 * Why the host did not write the resource, until a type is chosen anew.
	 */
	get rejection(): EditProblem | undefined {
		return this._rejection;
	}

	/**
	 * Subscribe to the changes of the writer.
	 * @param listener Invoked on every change.
	 * @returns A function that removes the subscription.
	 */
	subscribe(listener: () => void): () => void {
		this._listeners.add(listener);

		return () => this._listeners.delete(listener);
	}

	/**
	 * Write the resource with a type.
	 * @param type The type.
	 * @param missingPrefix The prefix the type is written with, where the document declares none
	 * for its namespace.
	 */
	write(type: NamedNode, missingPrefix?: ResourceOptionData['missingPrefix']): void {
		this._type = type;
		this._missingPrefix = missingPrefix;
		this._rejection = undefined;
		this._editing.requestWrite(this);
	}

	takeEdit(): EditOperation[] | undefined {
		const type = this._type;

		if (!type || this._written) {
			return undefined;
		}

		this._sending = true;

		const prefix = this._missingPrefix;
		const declaration: EditOperation[] = prefix ? [{ op: 'declarePrefix', prefix: prefix.prefix, namespace: prefix.namespace }] : [];

		return [...declaration, { op: 'addResource', subject: this.subject, types: [type], before: this._position }];
	}

	settle(outcome: EditOutcome): void {
		this._sending = false;

		if (outcome.ok) {
			this._written = true;
		} else {
			this._type = undefined;
			this._rejection = outcome.problem;
		}

		for (const listener of this._listeners) {
			listener();
		}
	}
}
