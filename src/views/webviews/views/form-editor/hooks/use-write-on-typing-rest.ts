import { useCallback, useEffect, useRef } from 'react';

/**
 * How long typing rests before what was typed is written.
 */
export const TYPING_REST_MS = 400;

/**
 * Write what is typed into a field once typing rests, rather than for every key: each key typed
 * starts the wait anew. A field that goes away drops the wait, as leaving its row writes anyway.
 * @param write Writes what was typed.
 * @returns Starts the wait anew, as a key typed does.
 */
export function useWriteOnTypingRest(write: () => void): () => void {
	const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const writeRef = useRef(write);

	writeRef.current = write;

	useEffect(() => () => clearTimeout(timerRef.current), []);

	return useCallback(() => {
		clearTimeout(timerRef.current);
		timerRef.current = setTimeout(() => writeRef.current(), TYPING_REST_MS);
	}, []);
}
