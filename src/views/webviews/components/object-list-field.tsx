import * as React from 'react';
import { FormEvent, KeyboardEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { VscodeTextfield } from '@vscode-elements/elements';

/**
 * Properties of the {@link ObjectListField} component.
 */
export interface ObjectListFieldProps {
	/**
	 * The value the field shows.
	 */
	value: string;

	/**
	 * The text shown while the field is empty.
	 */
	placeholder: string;

	/**
	 * The classes of the field.
	 */
	className?: string;

	/**
	 * When a typed value is handed over: at every keystroke, or once the field loses the focus or
	 * Enter is pressed, Escape bringing the value back.
	 */
	commitOn: 'input' | 'change';

	/**
	 * Whether the value cannot be changed.
	 */
	readOnly?: boolean;

	/**
	 * Takes the typed value.
	 */
	onCommit: (value: string) => void;

	/**
	 * Shown at the end of the field, such as the button removing the item.
	 */
	children?: ReactNode;
}

/**
 * A field of an item of an object list editor.
 * @param props The value and when it is handed over.
 * @returns The field.
 */
export function ObjectListField({ value, placeholder, className, commitOn, readOnly, onCommit, children }: ObjectListFieldProps): React.JSX.Element {
	const [text, setText] = useState(value);

	// The text handed over last, which is not handed over again, as when the field loses the focus
	// after Enter, before the value arrives.
	const committed = useRef<string>(undefined);

	// The text follows the value, as after a change made elsewhere.
	useEffect(() => {
		setText(value);
		committed.current = undefined;
	}, [value]);

	const commit = (): void => {
		if (text !== value && text !== committed.current) {
			committed.current = text;
			onCommit(text);
		}
	};

	const handleInput = (event: FormEvent<VscodeTextfield>): void => {
		setText(event.currentTarget.value);

		if (commitOn === 'input') {
			onCommit(event.currentTarget.value);
		}
	};

	const handleKeyDown = (event: KeyboardEvent<VscodeTextfield>): void => {
		if (commitOn !== 'change') {
			return;
		}

		if (event.key === 'Enter') {
			event.preventDefault();
			commit();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			committed.current = undefined;
			setText(value);
		}
	};

	return (
		<vscode-textfield
			className={className}
			value={text}
			placeholder={placeholder}
			readonly={readOnly}
			autocomplete="off"
			onInput={handleInput}
			onKeyDown={handleKeyDown}
			onBlur={commitOn === 'change' ? commit : undefined}
		>
			{children}
		</vscode-textfield>
	);
}
