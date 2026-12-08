/**
 * The language the form is chosen to be read in from its language menu: a language the document
 * writes, by its tag in lower case, or the values of every language side by side.
 */
export type LanguageChoice =
	| { kind: 'language'; language: string }
	| { kind: 'allLanguages' };
