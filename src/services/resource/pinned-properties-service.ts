import { OWL, RDF } from '@faubulous/mentor-rdf';
import { ScopeKey } from '@src/utilities/config-scope';
import { RdfDataFactory } from '@src/utilities/rdf-data-factory';
import { PinnedProperty } from '@src/services/resource/resource-card-data';

/**
 * The predicates pinned for each type, by type IRI, as one layer of the
 * `mentor.formEditor.pinnedProperties` setting holds them.
 */
export type PinLayer = Readonly<Record<string, readonly string[]>>;

/**
 * The key of the setting the pins of every resource are stored under, typed or not, besides those
 * of its types.
 */
export const ALL_RESOURCES_PIN_KEY = '*';

/**
 * A property pinned on the cards of a resource, with the scope it is pinned in.
 */
export interface ResolvedPin {
	/**
	 * The IRI of the predicate.
	 */
	predicate: string;

	/**
	 * Who it is pinned for.
	 */
	scope: ScopeKey;
}

/**
 * The layers of the setting a change of a pin writes; a layer the change leaves alone is absent.
 */
export interface PinChange {
	/**
	 * The new value of the workspace layer, pinned for everyone.
	 */
	workspace?: PinLayer;

	/**
	 * The new value of the user layer, pinned for oneself.
	 */
	user?: PinLayer;
}

/**
 * The values of the `mentor.formEditor.pinnedProperties` setting in each of its layers, as the
 * configuration reports them when inspected; each may hold anything.
 */
export interface PinSettingValues {
	/**
	 * The default value, which the extension contributes: the pins for everyone while the
	 * workspace names nothing for a type.
	 */
	defaultValue?: unknown;

	/**
	 * The value in the workspace settings: the pins for everyone.
	 */
	workspaceValue?: unknown;

	/**
	 * The value in the user settings: the pins for oneself.
	 */
	globalValue?: unknown;
}

/**
 * The properties shown on the collapsed cards of every resource of a type, pinned for everyone in
 * the workspace layer of the setting and for oneself in the user layer. The workspace layer names
 * the pins of a type for everyone; while it names nothing for a type, the default value of the
 * setting stands in for it. The pins of the user layer follow those for everyone. The entry
 * {@link ALL_RESOURCES_PIN_KEY} pins properties of every resource, ahead of those of its types; it
 * is how a resource of no known type pins.
 */
export class PinnedPropertiesService {
	/**
	 * Create the pins of the layers of the setting.
	 * @param _defaults The pins for everyone while the workspace names nothing for a type.
	 * @param _workspace The pins for everyone.
	 * @param _user The pins for oneself.
	 */
	constructor(private readonly _defaults: PinLayer = {}, private readonly _workspace: PinLayer = {}, private readonly _user: PinLayer = {}) { }

	/**
	 * Read the pins from the values of the layers of the setting.
	 * @param values The values, as the configuration reports them; none when absent.
	 * @param allResources The pins of every resource while the default value names none, such as
	 * the label and description predicates.
	 * @returns The pins.
	 */
	static fromSetting(values: PinSettingValues | undefined, allResources: readonly string[] = []): PinnedPropertiesService {
		const defaults = { [ALL_RESOURCES_PIN_KEY]: allResources, ..._layerOf(values?.defaultValue) };

		return new PinnedPropertiesService(defaults, _layerOf(values?.workspaceValue), _layerOf(values?.globalValue));
	}

	/**
	 * The pins of a resource of the given types, those of every resource first, then in the order
	 * of the types and of their pins, each predicate once; one pinned for everyone and for oneself
	 * counts as pinned for everyone.
	 * @param typeIris The types of the resource, asserted ones first.
	 * @returns The pins.
	 */
	pinsOf(typeIris: readonly string[]): ResolvedPin[] {
		const keys = _keysOf(typeIris);
		const shared = new Set(keys.flatMap(type => this._sharedOf(type)));
		const pins = new Map<string, ResolvedPin>();

		for (const type of keys) {
			for (const predicate of [...this._sharedOf(type), ...(this._user[type] ?? [])]) {
				if (!pins.has(predicate)) {
					pins.set(predicate, { predicate, scope: shared.has(predicate) ? 'workspace' : 'user' });
				}
			}
		}

		return Array.from(pins.values());
	}

	/**
	 * The type the pins of a resource are stored under, since a resource can have several: its
	 * primary asserted type, else the first type the store infers for it, passing over
	 * `owl:NamedIndividual`, which nearly every individual has; for a resource of no known type, the
	 * entry of every resource.
	 * @param asserted The types the document asserts, in order.
	 * @param inferred The types the store knows, inferred ones included.
	 * @returns The type, or {@link ALL_RESOURCES_PIN_KEY}.
	 */
	static pinTypeOf(asserted: readonly string[], inferred: readonly string[]): string {
		return _primaryOf(asserted) ?? _primaryOf(inferred) ?? ALL_RESOURCES_PIN_KEY;
	}

	/**
	 * The pins of a resource of the given types: those of every resource, then those of its types in
	 * their order. The type of a resource is what its title bar shows anyway, so it is never a pin;
	 * its label and description are pins like any other property.
	 * @param asserted The types the document asserts, in order.
	 * @param inferred The types the store knows, inferred ones included.
	 * @returns The pins.
	 */
	resolve(asserted: readonly string[], inferred: readonly string[]): PinnedProperty[] {
		return this.pinsOf(Array.from(new Set([...asserted, ...inferred])))
			.filter(pin => pin.predicate !== RDF.type)
			.map(pin => ({ predicate: RdfDataFactory.namedNode(pin.predicate), scope: pin.scope }));
	}

	/**
	 * The change that pins a property for a resource in a scope, or unpins it: the property leaves
	 * every type of the resource it is pinned for, and the entry of every resource, in both layers,
	 * and then joins the pins of the type new pins are stored under, in the scope given. Leaving a
	 * default writes the defaults of the type without it.
	 * @param typeIris The types of the resource.
	 * @param pinType The type new pins of the resource are stored under.
	 * @param predicate The IRI of the predicate.
	 * @param scope Who to pin it for, or `undefined` to unpin it.
	 * @returns The layers to write.
	 */
	withPin(typeIris: readonly string[], pinType: string, predicate: string, scope: ScopeKey | undefined): PinChange {
		const keys = _keysOf(typeIris);
		const workspace = this._without(keys, [predicate], type => this._sharedOf(type), this._workspace);
		const user = this._without(keys, [predicate], type => this._user[type] ?? [], this._user);

		if (scope === 'workspace') {
			workspace.layer = { ...workspace.layer, [pinType]: [...(workspace.layer[pinType] ?? this._sharedOf(pinType)), predicate] };
			workspace.changed = true;
		} else if (scope === 'user') {
			user.layer = { ...user.layer, [pinType]: [...(user.layer[pinType] ?? []), predicate] };
			user.changed = true;
		}

		return {
			...(workspace.changed ? { workspace: workspace.layer } : {}),
			...(user.changed ? { user: user.layer } : {})
		};
	}

	/**
	 * The change that unpins properties of a resource in the scopes given: each leaves every type of
	 * the resource it is pinned for, and the entry of every resource, in those scopes. Leaving a
	 * default writes the defaults of the type without it.
	 * @param typeIris The types of the resource.
	 * @param predicates The IRIs of the predicates.
	 * @param scopes The scopes to unpin them in.
	 * @returns The layers to write.
	 */
	withoutPins(typeIris: readonly string[], predicates: readonly string[], scopes: readonly ScopeKey[]): PinChange {
		const keys = _keysOf(typeIris);
		const workspace = scopes.includes('workspace') ? this._without(keys, predicates, type => this._sharedOf(type), this._workspace) : undefined;
		const user = scopes.includes('user') ? this._without(keys, predicates, type => this._user[type] ?? [], this._user) : undefined;

		return {
			...(workspace?.changed ? { workspace: workspace.layer } : {}),
			...(user?.changed ? { user: user.layer } : {})
		};
	}

	/**
	 * The pins of a type for everyone: those of the workspace layer, or those of the default value
	 * while it names nothing for the type.
	 * @param type The IRI of the type.
	 * @returns The predicates.
	 */
	private _sharedOf(type: string): readonly string[] {
		return this._workspace[type] ?? this._defaults[type] ?? [];
	}

	/**
	 * A layer with predicates taken from the pins of the given types.
	 * @param typeIris The types.
	 * @param predicates The predicates.
	 * @param pinsOf The pins of a type in the layer.
	 * @param layer The layer.
	 * @returns The new layer, and whether it changed.
	 */
	private _without(typeIris: readonly string[], predicates: readonly string[], pinsOf: (type: string) => readonly string[], layer: PinLayer): { layer: Record<string, readonly string[]>; changed: boolean } {
		const result: Record<string, readonly string[]> = { ...layer };
		let changed = false;

		for (const type of typeIris) {
			const pins = pinsOf(type);

			if (pins.some(pin => predicates.includes(pin))) {
				result[type] = pins.filter(candidate => !predicates.includes(candidate));
				changed = true;
			}
		}

		return { layer: result, changed };
	}
}

/**
 * Read one layer of the setting, leaving out what is not a list of predicate IRIs.
 * @param value The value of the layer.
 * @returns The layer.
 */
function _layerOf(value: unknown): PinLayer {
	if (!value || typeof value !== 'object') {
		return {};
	}

	return Object.fromEntries(Object.entries(value as Record<string, unknown>)
		.filter((entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every(item => typeof item === 'string')));
}

/**
 * The primary one of some types: the first other than `owl:NamedIndividual`, else that one.
 * @param types The types.
 * @returns The type, or `undefined` for none.
 */
function _primaryOf(types: readonly string[]): string | undefined {
	return types.find(type => type !== OWL.NamedIndividual) ?? types[0];
}

/**
 * The keys of the setting the pins of a resource of the given types are read from and taken out
 * of: the entry of every resource, then the types.
 * @param typeIris The types of the resource.
 * @returns The keys.
 */
function _keysOf(typeIris: readonly string[]): string[] {
	return [ALL_RESOURCES_PIN_KEY, ...typeIris.filter(type => type !== ALL_RESOURCES_PIN_KEY)];
}
