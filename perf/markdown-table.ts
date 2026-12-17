/**
 * Builds a Markdown table row by row; numbers are right-aligned.
 */
export class MarkdownTable {
	private readonly _rows: string[][] = [];

	/**
	 * @param _headers The column titles.
	 * @param _numericColumns The indexes of the columns to align right.
	 */
	constructor(private readonly _headers: string[], private readonly _numericColumns: number[] = []) { }

	/**
	 * Adds a row.
	 * @param cells The cells of the row, one per column.
	 */
	addRow(cells: (string | number)[]): void {
		this._rows.push(cells.map(cell => typeof cell === 'number' ? MarkdownTable.formatNumber(cell) : cell));
	}

	/**
	 * Renders the table as Markdown.
	 * @returns The Markdown text, ending in a line break.
	 */
	toString(): string {
		const separators = this._headers.map((_, column) => this._numericColumns.includes(column) ? '---:' : '---');
		const lines = [this._headers, separators, ...this._rows].map(row => `| ${row.join(' | ')} |`);

		return lines.join('\n') + '\n';
	}

	/**
	 * Formats a number with a precision that suits its size.
	 * @param value The number.
	 * @returns The formatted number.
	 */
	static formatNumber(value: number): string {
		if (!Number.isFinite(value)) {
			return '–';
		}

		if (Math.abs(value) >= 100 || Number.isInteger(value)) {
			return Math.round(value).toLocaleString('en-US');
		}

		return value.toFixed(Math.abs(value) >= 10 ? 1 : 2);
	}
}
