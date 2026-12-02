import { ReactNode, Ref, TextareaHTMLAttributes } from 'react';
import { HighlightedText } from './highlighted-text';

/**
 * Properties of the {@link AutoSizeTextarea} component.
 */
export interface AutoSizeTextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'className'> {
	/**
	 * The text.
	 */
	value: string;

	/**
	 * The class name of the box that holds the text, besides its own.
	 */
	className?: string;

	/**
	 * The class name of the text area, besides its own.
	 */
	inputClassName?: string;

	/**
	 * Holds the text area.
	 */
	inputRef?: Ref<HTMLTextAreaElement>;

	/**
	 * The text of the find of the form, whose matches in the text are marked behind it.
	 */
	highlight?: string;

	/**
	 * What follows the text in its flow, such as the annotation of a literal, which then wraps with
	 * the text.
	 */
	children?: ReactNode;
}

/**
 * A text area as high as its text: it lies over a hidden copy of the text, which gives the box its
 * height as the text wraps, so the area grows and shrinks with every line typed. The matches of the
 * find are marked in the copy, which wraps as the text does, so their marks show behind the text.
 * @param props The text and the attributes of the text area.
 * @returns The box with the text area.
 */
export function AutoSizeTextarea({ value, placeholder, className, inputClassName, inputRef, highlight, children, ...attributes }: AutoSizeTextareaProps): React.JSX.Element {
	return (
		<span className={`auto-size-text${className ? ` ${className}` : ''}`}>
			<span className="auto-size-copy" aria-hidden="true"><HighlightedText text={`${value || placeholder || ''}\u200B`} query={value ? highlight : undefined} /></span>
			{children}
			<textarea
				ref={inputRef}
				className={`auto-size-input${inputClassName ? ` ${inputClassName}` : ''}`}
				rows={1}
				value={value}
				placeholder={placeholder}
				spellCheck={false}
				{...attributes}
			/>
		</span>
	);
}
