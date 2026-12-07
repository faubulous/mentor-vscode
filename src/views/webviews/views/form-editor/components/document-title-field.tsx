import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { VscodeTextfield } from '@vscode-elements/elements';

/**
 * Properties of the {@link DocumentTitleField} component.
 */
export interface DocumentTitleFieldProps {
	/**
	 * The text the field starts with.
	 */
	initialText: string;

	/**
	 * What the field names the title by after its text, such as the property of the label.
	 */
	suffix: string;

	/**
	 * The text the field shows while it is empty.
	 */
	placeholder?: string;

	/**
	 * Called with the text of the field on Enter or as the field is left.
	 * @param text The text, without the white space around it.
	 */
	onCommit: (text: string) => void;

	/**
	 * Called on Escape, which gives up the text typed.
	 */
	onCancel: () => void;
}

/**
 * The field a title of the header of the form is edited in, in the size of the title, which takes
 * the focus as it appears: Enter and leaving the field hand on its text, once, Escape gives it up.
 * @param props The text, what the field names it by and what takes the text.
 * @returns The field.
 */
export function DocumentTitleField({ initialText, suffix, placeholder, onCommit, onCancel }: DocumentTitleFieldProps): React.JSX.Element {
	const [text, setText] = useState(initialText);
	const fieldRef = useRef<VscodeTextfield>(null);
	const doneRef = useRef(false);

	// The field takes the focus once it has drawn its input, which its host hands the focus on to.
	useEffect(() => {
		const field = fieldRef.current;

		if (field) {
			void field.updateComplete.then(() => field.focus());
		}
	}, []);

	// The field is left as it goes away after Enter or Escape, which hands nothing on again.
	const finish = (action: () => void): void => {
		if (!doneRef.current) {
			doneRef.current = true;
			action();
		}
	};

	const handleKeyDown = (event: KeyboardEvent<VscodeTextfield>): void => {
		if (event.key === 'Enter') {
			event.preventDefault();
			finish(() => onCommit(text.trim()));
		} else if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			finish(onCancel);
		}
	};

	return (
		<vscode-textfield
			className="document-header-title-field is-editing"
			value={text}
			placeholder={placeholder}
			aria-label="Title"
			autocomplete="off"
			ref={fieldRef}
			onInput={(event: FormEvent<VscodeTextfield>) => setText(event.currentTarget.value)}
			onKeyDown={handleKeyDown}
			onBlur={() => finish(() => onCommit(text.trim()))}
		>
			<span slot="content-after" className="document-header-title-suffix">{suffix}</span>
		</vscode-textfield>
	);
}
