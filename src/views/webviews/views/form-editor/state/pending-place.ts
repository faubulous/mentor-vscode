/**
 * Where the text typed for a new value of a row goes once it is taken: into a gap among the values,
 * before the value at `index`, or in the place of the value at `index`, which is edited in place.
 * Without a place the text goes after the values.
 */
export type PendingPlace =
	| { kind: 'insert'; index: number }
	| { kind: 'replace'; index: number };
