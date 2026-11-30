import { useEffect } from 'react';

/**
 * Report to the host whether the webview has the focus, now and whenever it takes or loses it, so
 * that the keys of the commands of the form editor are bound only while the form has it.
 * @param report Reports whether the webview has the focus; absent until the host can be reached.
 */
export function useFocusReport(report: ((focused: boolean) => void) | undefined): void {
	useEffect(() => {
		if (!report) {
			return;
		}

		const onFocus = (): void => report(true);
		const onBlur = (): void => report(false);

		window.addEventListener('focus', onFocus);
		window.addEventListener('blur', onBlur);
		report(document.hasFocus());

		return () => {
			window.removeEventListener('focus', onFocus);
			window.removeEventListener('blur', onBlur);
		};
	}, [report]);
}
