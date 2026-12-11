/**
 * The sections of the document settings, in the order of their list: the metadata, the statements
 * of the resource describing the document, and the namespaces it declares.
 */
export const DOCUMENT_SETTINGS_SECTIONS = ['metadata', 'namespaces'] as const;

/**
 * A section of the document settings.
 */
export type DocumentSettingsSection = (typeof DOCUMENT_SETTINGS_SECTIONS)[number];

/**
 * The names of the sections, as their list and their headings show them.
 */
export const DOCUMENT_SETTINGS_SECTION_LABELS: Readonly<Record<DocumentSettingsSection, string>> = {
	metadata: 'Metadata',
	namespaces: 'Namespaces'
};
