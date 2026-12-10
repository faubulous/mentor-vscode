/**
 * The views of the form a tab of its header shows below the header, in the order of the tabs:
 * the resources of the document, and the namespaces it declares.
 */
export const FORM_EDITOR_VIEWS = ['content', 'namespaces'] as const;

/**
 * A view of the form a tab of its header shows.
 */
export type FormEditorView = (typeof FORM_EDITOR_VIEWS)[number];
