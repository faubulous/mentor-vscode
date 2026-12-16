import { useCallback, useState } from 'react';
import { NamedNode } from '@rdfjs/types';
import { vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { ClassExpressionServiceStub } from '@src/utilities/mocks/class-expression-service-stub';
import { createEditingHostStub, EditingHostStub } from '@src/utilities/mocks/editing-host-fixtures';
import { createResourceDataServiceStub } from '@src/utilities/mocks/resource-data-service-fixtures';
import { createResourceListItem, createTypePills } from '@src/utilities/mocks/resource-list-item-fixtures';
import { createIriView, createLiteralView, createProperty, TEST_SUBJECT, withAnchors } from '@src/utilities/mocks/statement-fixtures';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { ContextBar } from '@src/views/webviews/views/form-editor/components/context-bar';
import { DocumentHeader } from '@src/views/webviews/views/form-editor/components/document-header';
import { focusSettingsButton } from '@src/views/webviews/views/form-editor/components/document-header-focus';
import { DocumentSettings, enterDocumentSettings } from '@src/views/webviews/views/form-editor/components/document-settings';
import { DocumentTitleRow } from '@src/views/webviews/views/form-editor/components/document-title-row';
import { LanguagePickerProps } from '@src/views/webviews/views/form-editor/components/language-picker';
import { MetadataSection } from '@src/views/webviews/views/form-editor/components/metadata-section';
import { NamespaceList } from '@src/views/webviews/views/form-editor/components/namespace-list';
import { ResourceCard } from '@src/views/webviews/views/form-editor/components/resource-card';
import { DocumentPosition, ResourceCardHeaderData } from '@src/views/webviews/views/form-editor/form-editor-model';
import { useDocumentHeaderDraft } from '@src/views/webviews/views/form-editor/hooks/use-document-header-draft';
import { useViewMemory } from '@src/views/webviews/views/form-editor/hooks/use-view-memory';
import { DocumentSettingsSection } from '@src/views/webviews/views/form-editor/state/document-settings-section';
import { EditingController } from '@src/views/webviews/views/form-editor/state/editing-controller';
import { FormEditorContext } from '@src/views/webviews/views/form-editor/state/form-editor-context';
import { FormEditorView } from '@src/views/webviews/views/form-editor/state/form-editor-view';

/**
 * The namespace of the Dublin Core terms.
 */
export const DC_NAMESPACE = 'http://purl.org/dc/terms/';

/**
 * The namespace of OWL.
 */
export const OWL_NAMESPACE = 'http://www.w3.org/2002/07/owl#';

/**
 * The description of the ontology of the document, short enough to fit its lines.
 */
export const SHORT_DESCRIPTION = 'A minimalist upper ontology for the enterprise.';

/**
 * Where the document writes its ontology.
 */
export const ONTOLOGY_POSITION: DocumentPosition = { line: 4, character: 0 };

/**
 * The ontology describing the document.
 */
export const ONTOLOGY = createResourceListItem('gist', {
	subject: TEST_SUBJECT,
	label: 'gist',
	types: createTypePills('Ontology'),
	position: ONTOLOGY_POSITION
});

/**
 * A resource of the content of the document.
 */
export const ACCOUNT = createResourceListItem('Account', { description: 'A record of what is owed', types: createTypePills('Class'), usageCount: 2 });

/**
 * The languages the document writes.
 */
export const LANGUAGES: LanguagePickerProps = { languageTags: { en: 'en', de: 'de' }, activeLanguage: 'en', allLanguages: false, onChoose: () => undefined };

/**
 * The statements of the ontology, with a description.
 * @param description The text of the description.
 * @returns The statements.
 */
function _ontologyBodyWith(description: string) {
	return withAnchors({
		subject: TEST_SUBJECT,
		predicates: [
			createProperty('rdf:type', [createIriView('owl:Ontology', 'Ontology')]),
			createProperty('rdfs:label', [createLiteralView('gist', 'en')]),
			createProperty('owl:versionInfo', [createLiteralView('13.0.0')]),
			createProperty('dcterms:description', [createLiteralView(description, 'en')]),
			createProperty('dcterms:creator', [createLiteralView('Semantic Arts')])
		]
	});
}

/**
 * What the header and the views of a document are rendered with in a test.
 */
export interface DocumentViewOptions {
	/**
	 * The resource describing the document; `null` where none describes it.
	 */
	documentResource?: ResourceCardHeaderData | null;

	/**
	 * The language picker; `null` where the document writes no language tags.
	 */
	languages?: LanguagePickerProps | null;

	/**
	 * Whether the document is read-only.
	 */
	readOnly?: boolean;

	/**
	 * The text of the description of the ontology.
	 */
	description?: string;

	/**
	 * The width of the view.
	 */
	width?: number;

	/**
	 * The view shown first.
	 */
	view?: FormEditorView;

	/**
	 * Whether the running head is shown above the header, as once the title has scrolled away.
	 */
	runningHead?: boolean;
}

/**
 * What a test of the header and the views of a document acts and looks with.
 */
export interface DocumentViewFixture {
	/**
	 * The host the edits go to.
	 */
	host: EditingHostStub;

	/**
	 * What the toggle of the inferred statements in the ⋮ menu of the form was called with.
	 */
	onHideInferred: ReturnType<typeof vi.fn>;

	/**
	 * What revealing in the text editor was called with.
	 */
	onRevealInTextEditor: ReturnType<typeof vi.fn>;

	/**
	 * Show the document as a resource describes it from now on.
	 * @param resource The resource.
	 */
	describeDocument: (resource: ResourceCardHeaderData) => Promise<void>;
}

/**
 * Render the header of the form above the view it shows, as the form does: the document settings,
 * with the metadata of the ontology and the namespaces, or the content, a card of another resource.
 * The settings button switches between them, a click on the title opens the metadata with the focus
 * in the title, and Escape in the settings returns to the content.
 * The views keep their scroll position and focus, the settings those of their sections, and Ctrl+↓
 * from the header goes into the settings.
 * @param options The document, its languages, whether it can be written, and the view.
 * @returns What the test acts and looks with.
 */
export function renderDocumentView(options: DocumentViewOptions = {}): DocumentViewFixture {
	const { readOnly = false, description = SHORT_DESCRIPTION, width = 1000 } = options;
	const documentResource = options.documentResource === null ? undefined : options.documentResource ?? { ...ONTOLOGY, description };
	const languages = options.languages === null ? undefined : options.languages ?? LANGUAGES;
	const host = createEditingHostStub();
	const editing = new EditingController(host);
	const dataService = createResourceDataServiceStub([_ontologyBodyWith(description)]);
	const onHideInferred = vi.fn();
	const onRevealInTextEditor = vi.fn();
	const namespaces = [{ prefix: 'owl', iri: OWL_NAMESPACE }, { prefix: 'dcterms', iri: DC_NAMESPACE }];
	const classExpressions = new ClassExpressionServiceStub({}, {}, { owl: OWL_NAMESPACE, dcterms: DC_NAMESPACE });
	let describe: (resource: ResourceCardHeaderData) => void = () => undefined;

	/**
	 * The header and its views, holding the view, the section and which resource describes the
	 * document.
	 * @returns The form.
	 */
	function Harness(): React.JSX.Element {
		const [oneLine, setOneLine] = useState(false);
		const [view, setView] = useState<FormEditorView>(options.view ?? 'content');
		const [section, setSection] = useState<DocumentSettingsSection>('metadata');
		const [titleFocusRequested, setTitleFocusRequested] = useState(false);
		const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
		const [described, setDescribed] = useState(documentResource);
		const resources = described ? [{ ...described, propertyCount: 1 }, ACCOUNT] : [ACCOUNT];
		const draft = useDocumentHeaderDraft({ documentResource: described?.subject as NamedNode | undefined, resources, namespaces, editing });
		const memory = useViewMemory(view, setView, scroller);
		const enterSettings = useCallback(() => enterDocumentSettings(scroller), [scroller]);

		const closeSettings = useCallback(() => {
			memory.select('content');
			focusSettingsButton(scroller);
		}, [memory, scroller]);

		const editTitle = useCallback(() => {
			memory.select('settings');
			setSection('metadata');
			setTitleFocusRequested(true);
		}, [memory]);

		describe = setDescribed;

		return (
			<div className="form-editor" style={{ width, height: 'auto', overflow: 'visible' }}>
				<FormEditorContext.Provider value={{ readOnly, editing: readOnly ? undefined : editing, namespaces, languageTags: languages?.languageTags ?? {}, resources: [ACCOUNT], classExpressions, oneLine, onRenameResource: vi.fn(), onRevealInTextEditor, labelPredicates: [RdfDataFactory.namedNode('http://www.w3.org/2000/01/rdf-schema#label')], markdownPredicates: [RdfDataFactory.namedNode(`${DC_NAMESPACE}description`)] }}>
					<div ref={setScroller} className="form-editor-scroll" style={{ overflow: 'visible' }}>
						{options.runningHead && (
							<ContextBar visible>
								<DocumentTitleRow
									fileName="gist.ttl"
									dataService={dataService}
									tools={{ documentResource: described, languages, formMenuItems: [], settingsOpen: view === 'settings', onToggleSettings: () => undefined, density: { oneLine, onChange: setOneLine } }}
									compact
									titleTooltip="Back to the top"
									onTitleClick={() => undefined}
								/>
							</ContextBar>
						)}
						<div className="form-editor-content">
							<DocumentHeader
								fileName="gist.ttl"
								documentResource={described}
								dataService={dataService}
								languages={languages}
								formMenuItems={[{ label: 'Hide Inferred Statements', onSelect: onHideInferred }]}
								settingsOpen={view === 'settings'}
								onToggleSettings={() => memory.select(view === 'settings' ? 'content' : 'settings')}
								onEditTitle={editTitle}
								onEnterSettings={enterSettings}
								density={{ oneLine, onChange: setOneLine }}
							/>
							<div ref={memory.panelRef} className="form-editor-view">
								{view === 'settings'
									? (
										<DocumentSettings
											section={section}
											onSectionChange={setSection}
											onClose={closeSettings}
											scrollElement={scroller}
											sections={{
												metadata: <MetadataSection fileName="gist.ttl" documentResource={described} dataService={dataService} draft={draft} focusTitle={titleFocusRequested} onTitleFocused={() => setTitleFocusRequested(false)} />,
												namespaces: <NamespaceList namespaces={namespaces} editing={readOnly ? undefined : editing} version={1} />
											}}
										/>
									)
									: (
										<div className="form-block is-resource">
											<ResourceCard cardHeader={ACCOUNT} dataService={dataService} expanded={false} onToggle={() => undefined} />
										</div>
									)}
							</div>
						</div>
					</div>
				</FormEditorContext.Provider>
			</div>
		);
	}

	render(<Harness />);

	return {
		host,
		onHideInferred,
		onRevealInTextEditor,
		describeDocument: async resource => {
			await act(async () => describe(resource));
		}
	};
}

/**
 * Wait until the text fields in the document have rendered, as a field is focused and read only
 * once it has.
 */
export async function waitForFields(): Promise<void> {
	await Promise.all(Array.from(document.querySelectorAll('vscode-textfield'), field => (field as unknown as { updateComplete: Promise<unknown> }).updateComplete));
}
