/**
 * The target of the value input of a row: the edit its text makes to the values once it is taken.
 * `insert` puts the value before the value at `index`, the gap the caret stands in; `replace` puts
 * it in the place of the value at `index`, which is being edited in place. Without a target the
 * value is appended after the values.
 */
export type ValueInputTarget =
	| { kind: 'insert'; index: number }
	| { kind: 'replace'; index: number };
