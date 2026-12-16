import { ClassExpressionKind, ManchesterExpressionData, TermData } from '../form-editor-model';
import { RowValue } from '../state/row-value';
import { EditedRow } from './edited-row';
import { ManchesterInput } from './manchester-input';
import { ManchesterText } from './manchester-text';

/**
 * The text of a new class expression, which nothing is typed into yet.
 */
const EMPTY_EXPRESSION: ManchesterExpressionData = { text: '', tokens: [] };

/**
 * Properties of the {@link ManchesterField} component.
 */
export interface ManchesterFieldProps {
	/**
	 * The expression, as the Manchester syntax writes it.
	 */
	expression: ManchesterExpressionData;

	/**
	 * Whether the row takes class expressions or data ranges.
	 */
	kind: ClassExpressionKind;

	/**
	 * The value the expression is.
	 */
	value: RowValue;

	/**
	 * The view of the value.
	 */
	view: TermData;

	/**
	 * The index of the value among the values of the row.
	 */
	index: number;

	/**
	 * The row, where it is edited.
	 */
	edited?: EditedRow;
}

/**
 * A blank node of a row of class expressions or data ranges as its expression in the Manchester
 * syntax, in place of its nested card, on a line of its own: highlighted text in a row that only
 * reads, the names of resources as their pills, and the text to type into in an edited row. A new
 * blank node takes the focus, as the text of a new expression.
 * @param props The expression, its value and the row.
 * @returns The field.
 */
export function ManchesterField({ expression, kind, value, view, index, edited }: ManchesterFieldProps): React.JSX.Element {
	if (edited) {
		return (
			<span className="statement-value manchester-field" data-value-index={index}>
				<ManchesterInput written={expression} kind={kind} value={value} index={index} anchor={value.kind === 'written' ? view.anchor : undefined} autoFocus={_isNewExpression(value)} edited={edited} />
			</span>
		);
	}

	return (
		<span className="statement-value manchester-field is-read-only" data-value-index={index}>
			<span className="manchester-text"><ManchesterText text={expression.text} tokens={expression.tokens} /></span>
		</span>
	);
}

/**
 * The class expression a value of a row of class expressions is shown as: a written blank node as
 * the Manchester syntax writes it, a node read from the text of an expression by that text, and a
 * new blank node as an empty expression to type. Anything else, a blank node that is no expression
 * or that has comments, has none and stays a nested card.
 * @param value The value.
 * @param view The view of the value.
 * @returns The expression, or `undefined` where the value is shown as it is.
 */
export function getManchesterExpression(value: RowValue, view: TermData): ManchesterExpressionData | undefined {
	if (value.kind === 'written') {
		return view.term.termType === 'BlankNode' ? view.manchester : undefined;
	}

	if (value.node?.manchester) {
		return value.node.manchester;
	}

	return _isNewExpression(value) ? EMPTY_EXPRESSION : undefined;
}

/**
 * Whether a value is a new blank node nothing was chosen or typed for yet, as `[` starts one.
 * @param value The value.
 * @returns `true` for such a node.
 */
function _isNewExpression(value: RowValue): boolean {
	return value.kind === 'term' && value.node !== undefined && !value.node.type && !value.node.copyOf && !value.node.pasted;
}
