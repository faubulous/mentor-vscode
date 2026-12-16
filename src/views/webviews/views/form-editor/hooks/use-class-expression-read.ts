import { useCallback, useEffect, useRef, useState } from 'react';
import { BlankNode, NamedNode } from '@rdfjs/types';
import { ClassExpressionTextRead } from '@src/services/editing/class-expression-text-reader';
import { ClassExpressionKind } from '../form-editor-model';
import { useFormEditorContext } from '../state/form-editor-context';

/**
 * How long typing rests before the text is read.
 */
const READ_DELAY_MS = 120;

/**
 * The row whose text is read.
 */
export interface ClassExpressionReadTarget {
	/**
	 * The resource of the row.
	 */
	subject: NamedNode | BlankNode;

	/**
	 * The IRI of the predicate of the row.
	 */
	predicate: string;

	/**
	 * Whether the row takes class expressions or data ranges; none for a row of names only.
	 */
	kind?: ClassExpressionKind;

	/**
	 * The anchors of the written values the text edits; none for new values only.
	 */
	anchors?: number[];

	/**
	 * The IRI each name the text was shown or inserted with stands for, by name.
	 */
	names?: Record<string, string>;
}

/**
 * What the host read a text as, and the text and caret it read.
 */
export interface ClassExpressionAnswer {
	/**
	 * The text read.
	 */
	text: string;

	/**
	 * Where the caret stood in the text.
	 */
	caret?: number;

	/**
	 * What the text reads as.
	 */
	read: ClassExpressionTextRead;
}

/**
 * Reads the text of a row of class expressions.
 */
export interface ClassExpressionReading {
	/**
	 * The last answer that was for the text typed last when it came; the text it is for tells
	 * whether it still is.
	 */
	answer?: ClassExpressionAnswer;

	/**
	 * Read a text once typing rests, with what may be written at the caret.
	 * @param text The text.
	 * @param caret Where the caret stands.
	 * @param now Whether the text is read at once, as Ctrl+Space asks for.
	 */
	request: (text: string, caret: number, now?: boolean) => void;

	/**
	 * Read a text at once, unless it is read already, as writing it needs.
	 * @param text The text.
	 * @returns What the text reads as, or `undefined` where nothing reads it.
	 */
	settle: (text: string) => Promise<ClassExpressionTextRead | undefined>;

	/**
	 * Forget the answers, as when the text goes back to what is written.
	 */
	reset: () => void;
}

/**
 * Read the text of a row of class expressions as it is typed: once typing rests, and only the text
 * typed last, so an answer for a text the row has moved on from is dropped.
 * @param target The row, or `undefined` where its text cannot be read yet.
 * @returns The reading.
 */
export function useClassExpressionRead(target: ClassExpressionReadTarget | undefined): ClassExpressionReading {
	const { classExpressions } = useFormEditorContext();
	const [answer, setAnswer] = useState<ClassExpressionAnswer>();
	const answerRef = useRef<ClassExpressionAnswer | undefined>(undefined);
	const latestRef = useRef<{ text: string; caret?: number } | undefined>(undefined);
	const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const targetRef = useRef(target);

	targetRef.current = target;

	const send = useCallback(async (text: string, caret?: number): Promise<ClassExpressionTextRead | undefined> => {
		const row = targetRef.current;

		if (!classExpressions || !row) {
			return undefined;
		}

		const read = await classExpressions.read({ ...row, text, caret });
		const latest = latestRef.current;

		if (latest?.text === text) {
			const answered = { text, caret, read };

			answerRef.current = answered;
			setAnswer(answered);
		}

		return read;
	}, [classExpressions]);

	const request = useCallback((text: string, caret: number, now = false): void => {
		latestRef.current = { text, caret };
		clearTimeout(timerRef.current);

		if (now) {
			void send(text, caret);
		} else {
			timerRef.current = setTimeout(() => void send(text, caret), READ_DELAY_MS);
		}
	}, [send]);

	const settle = useCallback((text: string): Promise<ClassExpressionTextRead | undefined> => {
		if (answerRef.current?.text === text) {
			return Promise.resolve(answerRef.current.read);
		}

		clearTimeout(timerRef.current);
		latestRef.current = { text, caret: latestRef.current?.text === text ? latestRef.current.caret : undefined };

		return send(text, latestRef.current.caret);
	}, [send]);

	const reset = useCallback((): void => {
		clearTimeout(timerRef.current);
		latestRef.current = undefined;
		answerRef.current = undefined;
		setAnswer(undefined);
	}, []);

	useEffect(() => () => clearTimeout(timerRef.current), []);

	return { answer, request, settle, reset };
}
