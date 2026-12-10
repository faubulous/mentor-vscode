/**
 * The views of the form a tab of its header shows below the header, in the order of the tabs:
 * the settings of the document, its metadata and the namespaces it declares, and its content, the
 * resources it describes.
 */
export const FORM_EDITOR_VIEWS = ['settings', 'content'] as const;

/**
 * A view of the form a tab of its header shows.
 */
export type FormEditorView = (typeof FORM_EDITOR_VIEWS)[number];
