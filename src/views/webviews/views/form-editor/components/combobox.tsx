import { FormEvent, KeyboardEvent, MouseEvent, ReactNode, Ref, RefCallback, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { VscodeTextfield } from '@vscode-elements/elements';
import { TermMarks } from '@src/utilities/term-marks';
import { ResourceIcon } from './resource-icon';

/**
 * How many options the list shows at most.
 */
const MAX_OPTIONS = 50;

/**
 * One option a combobox offers.
 */
export interface ComboboxOption<T> {
	/**
	 * The text the option is shown by.
	 */
	label: string;

	/**
	 * What is shown after the label, muted, such as an IRI.
	 */
	detail?: string;

	/**
	 * The glyph shown before the label, such as that of the kind of a term.
	 */
	iconName?: string;

	/**
	 * A remark shown after the label, such as what else picking the option does.
	 */
	hint?: string;

	/**
	 * The marks shown at the end of the option, which tell why it is offered where it stands, such
	 * as `required` or how often the document uses it.
	 */
	marks?: readonly string[];

	/**
	 * What picking the option yields.
	 */
	value: T;
}

/**
 * Properties of the {@link Combobox} component.
 */
export interface ComboboxProps<T> {
	/**
	 * The text typed into the field.
	 */
	text: string;

	/**
	 * Called with the text as it is typed.
	 */
	onTextChange: (text: string) => void;

	/**
	 * The options that match the typed text, best first, as the caller matched them.
	 */
	options: readonly ComboboxOption<T>[];

	/**
	 * Whether the list opens when the field takes the focus, rather than once something is typed.
	 */
	openOnFocus?: boolean;

	/**
	 * Whether the field only reads: it takes no typing, as while something else must be chosen
	 * first, and opens no list. It still takes the focus and shows its caret, which moves and
	 * selects in its text as in any other field.
	 */
	readOnly?: boolean;

	/**
	 * Called with the value of the option picked.
	 */
	onPick: (value: T) => void;

	/**
	 * Called with the typed text when Enter is pressed and no option matches it.
	 */
	onCreate?: (text: string) => void;

	/**
	 * Called when Escape is pressed while the list is closed.
	 */
	onCancel?: () => void;

	/**
	 * Called with a key the combobox does not take, such as Backspace in the empty field, and with
	 * Enter and Escape while the list is closed, before the combobox acts on them; preventing their
	 * default keeps the combobox from acting on them.
	 */
	onKeyDown?: (event: KeyboardEvent<VscodeTextfield>) => void;

	/**
	 * Called when the field takes the focus.
	 */
	onFocus?: () => void;

	/**
	 * Called when the field loses the focus, after the list closed.
	 */
	onBlur?: () => void;

	/**
	 * What the field is called for assistive technology.
	 */
	label: string;

	/**
	 * The hint shown while nothing is typed.
	 */
	placeholder?: string;

	/**
	 * The tooltip of the field.
	 */
	title?: string;

	/**
	 * A class for the field.
	 */
	className?: string;

	/**
	 * The field, for the caller to focus.
	 */
	fieldRef?: Ref<VscodeTextfield>;

	/**
	 * Where the field stands in the order of Tab: `-1` keeps it out, so only a click or a key that
	 * asks for it puts the focus in it.
	 */
	tabIndex?: number;

	/**
	 * What follows the text of the field, as the kind of a new value does: it stands right after the
	 * typed text, or after the placeholder while the field is empty.
	 */
	suffix?: ReactNode;
}

/**
 * A text field with a list of options under it, as a combobox does: the caller matches the options
 * to the typed text and ranks them, and they are shown as given, each on one line. Typing opens
 * the list and highlights the best match, as Ctrl+Space does, which asks for the completions as in
 * the editors of VS Code; the arrows move the highlight while the list is open, and are left to the
 * field and the form while it is closed. Enter picks the highlight or, with no match, takes the
 * typed text, Escape closes the list and with the list closed cancels, and a click picks an
 * option; while the list is closed, the field may act on Enter and Escape first. The focus stays
 * in the field throughout; the list opens in the top layer of the
 * page, so no card covers it, and is styled with the list colours of the theme. A suffix follows
 * the text, placed by a hidden copy of it.
 * @param props The text, the options and what to do with a pick.
 * @returns The combobox.
 */
export function Combobox<T>(props: ComboboxProps<T>): React.JSX.Element {
	const { text, onTextChange, options, openOnFocus = false, readOnly = false, onPick, onCreate, onCancel, onKeyDown, onFocus, onBlur, label, placeholder, title, className, fieldRef, tabIndex, suffix } = props;
	const listId = useId();
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(0);
	const matches = useMemo(() => options.slice(0, MAX_OPTIONS), [options]);
	const shown = open && !readOnly && matches.length > 0;
	const ownField = useRef<VscodeTextfield | null>(null);
	const setField = useCallback<RefCallback<VscodeTextfield>>(element => {
		ownField.current = element;
		_assignRef(fieldRef, element);

		// The input the field wraps sets its text as the field is set, as the italics of what is
		// inferred, which the style browsers give inputs would keep from it.
		void element?.updateComplete.then(() => element.wrappedElement?.style.setProperty('font-style', 'inherit'));
	}, [fieldRef]);

	// The field shows the text it is given after every render, before anything moves the focus, as
	// starting a literal does: the field renders a new value later, and a blur in between would read
	// the old one back; and text its owner took elsewhere, which leaves the text as it was, goes.
	useLayoutEffect(() => {
		_showText(ownField.current, text);
	});

	// The best match is highlighted while typing and as the options arrive, so Enter picks it.
	useEffect(() => setActive(0), [text, options]);

	// A field that only reads turns away what would change its text, rather than being read-only to
	// the browser, which would hide its caret.
	useEffect(() => {
		const field = ownField.current;

		if (!readOnly || !field) {
			return;
		}

		const refuse = (event: Event): void => event.preventDefault();

		field.addEventListener('beforeinput', refuse);

		return () => field.removeEventListener('beforeinput', refuse);
	}, [readOnly]);

	const pick = (option: ComboboxOption<T>): void => {
		setOpen(false);
		onPick(option.value);
	};

	const handleKeyDown = (event: KeyboardEvent<VscodeTextfield>): void => {
		// An arrow with a modifier is a command of the form, such as Ctrl+↓ to the next row.
		if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)) {
			onKeyDown?.(event);
			return;
		}

		// Ctrl+Space asks for the completions, on macOS too, as in the editors of VS Code.
		if (event.key === ' ' && event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
			event.preventDefault();
			setOpen(true);
			return;
		}

		// Alt+Enter takes the text as Enter does, and goes on up to the form, whose command adds a
		// property after the field.
		const addsProperty = event.key === 'Enter' && event.altKey;

		// While the list is closed, Enter and Escape go to the field first, which may act on them itself.
		if ((event.key === 'Enter' || event.key === 'Escape') && !shown && !addsProperty) {
			onKeyDown?.(event);

			if (event.defaultPrevented) {
				return;
			}
		}

		switch (event.key) {
			case 'ArrowDown':
			case 'ArrowUp':
				if (!shown) {
					onKeyDown?.(event);
					return;
				}

				event.preventDefault();
				setActive(current => (current + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);

				return;
			case 'Enter':
				event.preventDefault();

				if (!addsProperty) {
					event.stopPropagation();
				}

				if (shown) {
					pick(matches[Math.min(active, matches.length - 1)]);
				} else if (text.trim() !== '') {
					onCreate?.(text);
				}

				return;
			case 'Escape':
				// The list of an empty field, which opened by itself, closes on the way out of the field.
				if (shown && text.trim() === '') {
					setOpen(false);
					onKeyDown?.(event);
				} else if (shown) {
					event.preventDefault();
					event.stopPropagation();
					setOpen(false);
				} else if (onCancel) {
					event.preventDefault();
					event.stopPropagation();
					onCancel();
				}

				return;
			case 'Tab':
				// Tab takes the highlighted option, as in the suggestions of VS Code, and moves the focus
				// on, unless taking it moved the focus already, as a new row does to its values.
				if (shown && !event.shiftKey) {
					const field = event.currentTarget;

					flushSync(() => pick(matches[Math.min(active, matches.length - 1)]));

					if (!field.contains(field.ownerDocument.activeElement) && field.ownerDocument.activeElement !== field) {
						event.preventDefault();
					}
				} else {
					setOpen(false);
				}

				return;
			default:
				onKeyDown?.(event);
		}
	};

	const handleInput = (event: FormEvent<VscodeTextfield>): void => {
		// What could not be turned away, as the text of an input method, goes again.
		if (readOnly) {
			_showText(event.currentTarget, text);

			return;
		}

		setOpen(true);
		onTextChange(event.currentTarget.value);
	};

	const handleFocus = (): void => {
		setOpen(openOnFocus);
		onFocus?.();
	};

	const handleBlur = (): void => {
		setOpen(false);
		onBlur?.();
	};

	return (
		<span className="combobox">
			<vscode-textfield
				ref={setField}
				className={`input-field${className ? ` ${className}` : ''}`}
				value={text}
				placeholder={placeholder}
				title={title}
				aria-readonly={readOnly ? 'true' : undefined}
				tabIndex={tabIndex}
				aria-label={label}
				role="combobox"
				aria-expanded={shown}
				aria-controls={listId}
				aria-autocomplete="list"
				autocomplete="off"
				onInput={handleInput}
				onKeyDown={handleKeyDown}
				onFocus={handleFocus}
				onBlur={handleBlur}
			/>
			{suffix && (
				<span className="combobox-suffix">
					<span className="combobox-suffix-copy" aria-hidden="true">{text || placeholder}</span>
					{suffix}
				</span>
			)}
			{shown && (
				<ul id={listId} ref={showInTopLayer} popover="manual" className="combobox-list" role="listbox" aria-label={label}>
					{matches.map((option, index) => (
						<li
							key={index}
							className={`combobox-option${index === active ? ' is-active' : ''}`}
							role="option"
							aria-selected={index === active}
							// The field keeps the focus, so the press must not take it.
							onMouseDown={(event: MouseEvent) => event.preventDefault()}
							onMouseEnter={() => setActive(index)}
							onClick={() => pick(option)}
						>
							{option.iconName && <ResourceIcon iconName={option.iconName} size={14} />}
							<span className="combobox-option-label">{option.label}</span>
							{option.detail && <span className="combobox-option-detail">{option.detail}</span>}
							<OptionMarks marks={option.marks} />
							{option.hint && <span className="combobox-option-hint">{option.hint}</span>}
						</li>
					))}
				</ul>
			)}
			<span className="combobox-status" role="status" aria-live="polite">{shown ? matches[active]?.label : ''}</span>
		</span>
	);
}

/**
 * The marks at the end of an option, muted as its IRI is, but for `required`, which stands out.
 * @param props The marks, if any.
 * @returns The marks, or nothing where there are none.
 */
export function OptionMarks({ marks }: { marks?: readonly string[] }): React.JSX.Element | null {
	if (!marks || marks.length === 0) {
		return null;
	}

	return (
		<span className="combobox-option-marks">
			{marks.map(mark => <span key={mark} className={`combobox-option-mark${mark === TermMarks.REQUIRED ? ' is-required' : ''}`}>{mark}</span>)}
		</span>
	);
}

/**
 * Show a pop-up in the top layer of the page, above the cards and bars that would cover it,
 * placed by the anchor its styles name; used as the ref of a popover element.
 * @param popup The pop-up, or `null` once it is gone.
 */
export function showInTopLayer(popup: HTMLElement | null): void {
	if (popup && typeof popup.showPopover === 'function' && !popup.matches(':popover-open')) {
		popup.showPopover();
	}
}

/**
 * Hand an element to a ref the caller passed, an object or a function.
 * @param ref The ref, if any.
 * @param element The element, or `null` once it is gone.
 */
function _assignRef<T>(ref: Ref<T> | undefined, element: T | null): void {
	if (typeof ref === 'function') {
		ref(element);
	} else if (ref) {
		ref.current = element;
	}
}

/**
 * Show a text in a field, and in the input it wraps, where they show another.
 * @param field The field.
 * @param text The text.
 */
function _showText(field: VscodeTextfield | null, text: string): void {
	const input = field?.wrappedElement;

	if (field && field.value !== text) {
		field.value = text;
	}

	if (input && input.value !== text) {
		input.value = text;
	}
}
