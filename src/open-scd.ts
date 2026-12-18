import {
  customElement,
  html,
  LitElement,
  property,
  state,
  TemplateResult,
} from 'lit-element';

import {
  newLogEvent,
  newOpenDocEvent,
  newPendingStateEvent,
} from '@compas-oscd/core';

import './addons/CompasSession.js';
import './addons/CompasLayout.js';

import '@compas-oscd/open-scd/addons/Waiter.js';
import '@compas-oscd/open-scd/addons/Settings.js';
import '@compas-oscd/open-scd/dist/addons/History.js';
import {
  initializeNsdoc,
  Nsdoc,
} from '@compas-oscd/open-scd/dist/foundation/nsdoc.js';
import {
  InstalledOfficialPlugin,
  Plugin,
  MenuPosition,
  PluginKind,
  ContentContext,
} from '@compas-oscd/open-scd/dist/plugin.js';
import { ActionDetail } from '@material/mwc-list';

import { officialPlugins as builtinPlugins } from '../public/js/plugins.js';
import type { Plugin as CorePlugin } from '@compas-oscd/core';
import { XMLEditor } from '@openscd/oscd-editor';
import {
  newConfigurePluginEvent,
  ConfigurePluginEvent,
} from '@compas-oscd/open-scd/dist/plugin.events.js';
import { pluginTag } from '@compas-oscd/open-scd/dist/plugin-tag.js';
import packageJson from '../package.json';
import { CompasSclDataService } from './compas-services/CompasSclDataService.js';
import { createLogEvent } from './compas-services/foundation.js';
import { languages, loader } from './translations/loader.js';
import { registerOscdPlugins, OscdPluginSrc } from './oscd-plugins.js';
import { registerCompasPlugins, CompasPluginSrc } from './compas-plugins.js';

const LNODE_LIB_DOC_ID = 'fc55c46d-c109-4ccd-bf66-9f1d0e135689';

interface ListedPluginConfig {
  name?: string;
  src?: string;
  icon?: string;
  active?: boolean;
  activeByDefault?: boolean;
  requireDoc?: boolean;
  position?: MenuPosition | number;
}

interface ListedPluginSet {
  menu?: ListedPluginConfig[];
  editor?: ListedPluginConfig[];
  validator?: ListedPluginConfig[];
}

function isCustomerPluginSet(value: unknown): value is ListedPluginSet {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const set = value as Record<string, unknown>;
  return (['menu', 'editor', 'validator'] as const).every(key => {
    const list = set[key];
    return list === undefined || Array.isArray(list);
  });
}

function isAppendedPlugin(
  plugin: unknown,
  shippedSrcs: Set<string>
): plugin is ListedPluginConfig & { name: string; src: string } {
  if (plugin === null || typeof plugin !== 'object') {
    return false;
  }
  const entry = plugin as ListedPluginConfig;
  return (
    typeof entry.name === 'string' &&
    entry.name !== '' &&
    typeof entry.src === 'string' &&
    entry.src !== '' &&
    !shippedSrcs.has(entry.src)
  );
}

function appendedPlugins(
  plugins: ListedPluginConfig[] | undefined,
  kind: PluginKind,
  shippedSrcs: Set<string>
): Plugin[] {
  const parsed: Plugin[] = [];
  for (const entry of plugins ?? []) {
    if (!isAppendedPlugin(entry, shippedSrcs)) {
      continue;
    }
    let position: MenuPosition | undefined = entry.position as MenuPosition;
    if (kind !== 'menu' || typeof entry.position === 'number') {
      position = undefined;
    }
    parsed.push({
      ...entry,
      position,
      kind,
      active: entry.active ?? false,
      activeByDefault: entry.active ?? entry.activeByDefault ?? false,
    });
  }
  return parsed;
}

/** The `<open-scd>` custom element is the main entry point of the
 * Open Substation Configuration Designer. */
@customElement('open-scd')
export class OpenSCD extends LitElement {
  private readonly languageConfig = { loader, languages };
  render(): TemplateResult {
    return html`<compas-session>
      <oscd-waiter>
        <oscd-settings
          .host=${this}
          .nsdUploadButton=${false}
          .languageConfig=${this.languageConfig}
        >
          <oscd-wizards .host=${this}>
            <oscd-history .host=${this} .editor=${this.editor}>
              <oscd-editor
                .doc=${this.doc}
                .docName=${this.docName}
                .docId=${this.docId}
                .host=${this}
                .editCount=${this.editCount}
                .editor=${this.editor}
              >
                <compas-layout
                  @add-external-plugin=${this.handleAddExternalPlugin}
                  @oscd-configure-plugin=${this.handleConfigurationPluginEvent}
                  @set-plugins=${(e: SetPluginsEvent) =>
                    this.setPlugins(e.detail.selectedPlugins)}
                  .host=${this}
                  .doc=${this.doc}
                  .docName=${this.docName}
                  .editCount=${this.editCount}
                  .plugins=${this.storedPlugins}
                  .editor=${this.editor}
                  .compasApi=${this.compasApi}
                >
                </compas-layout>
              </oscd-editor>
            </oscd-history>
          </oscd-wizards>
        </oscd-settings>
      </oscd-waiter>
    </compas-session>`;
  }

  @property({ attribute: false })
  doc: XMLDocument | null = null;
  /** The name of the current [[`doc`]] */
  @property({ type: String }) docName = '';
  /** The UUID of the current [[`doc`]] */
  @property({ type: String }) docId = '';

  editor = new XMLEditor();

  /** Object containing all *.nsdoc files and a function extracting element's label form them*/
  @property({ attribute: false })
  nsdoc: Nsdoc = initializeNsdoc();

  private currentSrc = '';
  /** The current file's URL. `blob:` URLs are *revoked after parsing*! */
  @property({ type: String })
  get src(): string {
    return this.currentSrc;
  }
  set src(value: string) {
    this.currentSrc = value;
    this.dispatchEvent(newPendingStateEvent(this.loadDoc(value)));
  }

  @state() storedPlugins: Plugin[] = [];

  @state() private editCount = -1;

  private readonly unsubscribers: (() => any)[] = [];

  /** Loads and parses an `XMLDocument` after [[`src`]] has changed. */
  private async loadDoc(src: string): Promise<void> {
    const response = await fetch(src);
    const text = await response.text();
    if (!text) return;

    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const docName = src;
    this.dispatchEvent(newOpenDocEvent(doc, docName));

    if (src.startsWith('blob:')) URL.revokeObjectURL(src);
  }

  private _lNodeLibrary: Document | null = null;
  public compasApi: CompasApi;

  constructor() {
    super();
    this.compasApi = {
      lNodeLibrary: {
        loadLNodeLibrary: async () => {
          const doc = await this.loadLNodeLibrary();
          return doc;
        },
        lNodeLibrary: () => this._lNodeLibrary,
      },
    };
  }

  private async loadLNodeLibrary(): Promise<Document | null> {
    try {
      const doc = await CompasSclDataService().getSclDocument(
        this,
        'LNT',
        LNODE_LIB_DOC_ID
      );
      if (doc instanceof Document) {
        this._lNodeLibrary = doc;
        return doc;
      }
      return null;
    } catch (reason) {
      createLogEvent(this, reason);
      return null;
    }
  }

  /**
   *
   * @deprecated Use `handleConfigurationPluginEvent` instead
   */
  public handleAddExternalPlugin(e: AddExternalPluginEvent) {
    const { name, kind } = e.detail.plugin;

    const event = newConfigurePluginEvent(name, kind, e.detail.plugin);

    this.handleConfigurationPluginEvent(event);
  }

  public handleConfigurationPluginEvent(e: ConfigurePluginEvent) {
    const { name, kind, config } = e.detail;

    const hasPlugin = this.hasPlugin(name, kind);
    const hasConfig = config !== null;
    const isChangeEvent = hasPlugin && hasConfig;
    const isRemoveEvent = hasPlugin && !hasConfig;
    const isAddEvent = !hasPlugin && hasConfig;

    // the `&& config`is only because typescript
    // cannot infer that `isChangeEvent` and `isAddEvent` implies `config !== null`
    if (isChangeEvent && config) {
      this.changePlugin(config);
    } else if (isRemoveEvent) {
      this.removePlugin(name, kind);
    } else if (isAddEvent && config) {
      this.addPlugin(config);
    } else {
      const event = newLogEvent({
        kind: 'error',
        title: 'Invalid plugin configuration event',
        message: JSON.stringify({ name, kind, config }),
      });
      this.dispatchEvent(event);
    }
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.checkAppVersion();
    registerOscdPlugins();
    registerCompasPlugins();
    this.loadPlugins();

    this.unsubscribers.push(this.editor.subscribe(() => this.editCount++));

    // TODO: let Lit handle the event listeners, move to render()
    this.addEventListener('reset-plugins', this.resetPlugins);
  }

  disconnectedCallback(): void {
    this.unsubscribers.forEach(u => u());
  }

  /**
   *
   * @param name
   * @param kind
   * @returns the index of the plugin in the stored plugin list
   */
  private findPluginIndex(name: string, kind: PluginKind): number {
    return this.storedPlugins.findIndex(
      p => p.name === name && p.kind === kind
    );
  }

  private hasPlugin(name: string, kind: PluginKind): boolean {
    return this.findPluginIndex(name, kind) > -1;
  }

  private removePlugin(name: string, kind: PluginKind) {
    const newPlugins = this.storedPlugins.filter(
      p => p.name !== name || p.kind !== kind
    );
    this.updateStoredPlugins(newPlugins);
  }

  private addPlugin(plugin: Plugin) {
    const newPlugins = [...this.storedPlugins, plugin];
    this.updateStoredPlugins(newPlugins);
  }

  /**
   *
   * @param plugin
   * @throws if the plugin is not found
   */
  private changePlugin(plugin: Plugin) {
    const storedPlugins = this.storedPlugins;
    const { name, kind } = plugin;
    const pluginIndex = this.findPluginIndex(name, kind);

    if (pluginIndex < 0) {
      const event = newLogEvent({
        kind: 'error',
        title: 'Plugin not found, stopping change process',
        message: JSON.stringify({ name, kind }),
      });
      this.dispatchEvent(event);
      return;
    }

    const pluginToChange = storedPlugins[pluginIndex];
    const changedPlugin = { ...pluginToChange, ...plugin };
    const newPlugins = [...storedPlugins];
    newPlugins.splice(pluginIndex, 1, changedPlugin);

    this.updateStoredPlugins(newPlugins);
  }

  private resetPlugins(): void {
    const builtInPlugins = this.getBuiltInPlugins();
    const allPlugins = [...builtInPlugins, ...this.parsedPlugins];

    const newPluginConfigs = allPlugins.map(plugin => {
      return {
        ...plugin,
        active: plugin.activeByDefault ?? false,
      };
    });

    this.storePlugins(newPluginConfigs);
  }

  /**
   * @prop plugins - Set from outside, or loaded from /conf/customer-plugins.json when unset.
   */
  @property({ type: Object })
  plugins?: ListedPluginSet;

  get parsedPlugins(): Plugin[] {
    const plugins = this.plugins ?? {};
    const shippedSrcs = new Set(
      this.getBuiltInPlugins().map(plugin => plugin.src)
    );
    return [
      ...appendedPlugins(plugins.menu, 'menu', shippedSrcs),
      ...appendedPlugins(plugins.editor, 'editor', shippedSrcs),
      ...appendedPlugins(plugins.validator, 'validator', shippedSrcs),
    ];
  }

  private updateStoredPlugins(newPlugins: Plugin[]) {
    //
    // Generate content of each plugin
    //
    const plugins = newPlugins.map(plugin => {
      const isInstalled = plugin.src && plugin.active;
      if (!isInstalled) {
        return plugin;
      }

      return this.addContent(plugin);
    });

    //
    // Merge built-in plugins
    //
    const mergedPlugins = plugins.map(plugin => {
      const isBuiltIn = !plugin?.official;
      if (!isBuiltIn) {
        return plugin;
      }

      const builtInPlugin = [
        ...this.getBuiltInPlugins(),
        ...this.parsedPlugins,
      ].find(p => p.src === plugin.src);

      return <Plugin>{
        ...builtInPlugin,
        ...plugin,
      };
    });
    this.storePlugins(mergedPlugins);
  }

  private storePlugins(plugins: Plugin[]) {
    this.storedPlugins = plugins;
    const pluginConfigs = JSON.stringify(plugins.map(withoutContent));
    localStorage.setItem('plugins', pluginConfigs);
  }

  private getPluginConfigsFromLocalStorage(): Plugin[] {
    const pluginsConfigStr = localStorage.getItem('plugins') ?? '[]';
    return JSON.parse(pluginsConfigStr) as Plugin[];
  }

  public get locale(): string {
    return navigator.language || 'en-US';
  }

  get docs(): Record<string, XMLDocument> {
    const docs: Record<string, XMLDocument> = {};

    if (this.doc) {
      docs[this.docName] = this.doc;
    }

    return docs;
  }

  private setPlugins(selectedPlugins: Plugin[]) {
    const newPlugins: Plugin[] = this.storedPlugins.map(storedPlugin => {
      const isSelected = selectedPlugins.some(selectedPlugin => {
        return (
          selectedPlugin.name === storedPlugin.name &&
          selectedPlugin.src === storedPlugin.src
        );
      });
      return {
        ...storedPlugin,
        active: isSelected,
      };
    });

    this.updateStoredPlugins(newPlugins);
  }

  private async loadCustomerPlugins(): Promise<void> {
    let response: Response;
    try {
      response = await fetch('/conf/customer-plugins.json');
    } catch {
      return;
    }
    if (!response.ok) {
      return;
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch (reason) {
      console.warn('Invalid /conf/customer-plugins.json', reason);
      return;
    }
    if (!isCustomerPluginSet(parsed)) {
      console.warn('Invalid /conf/customer-plugins.json');
      return;
    }
    this.plugins = parsed;
  }

  private async loadPlugins(): Promise<void> {
    await this.removeLegacyWorkboxCaches();
    if (this.plugins == null) {
      await this.loadCustomerPlugins();
    }

    const localPluginConfigs = this.getPluginConfigsFromLocalStorage();
    const catalog = [...this.getBuiltInPlugins(), ...this.parsedPlugins];

    const overwritesOfBultInPlugins = localPluginConfigs.filter(p => {
      return catalog.some(b => b.src === p.src);
    });

    const userInstalledPlugins = localPluginConfigs.filter(p => {
      return !catalog.some(b => b.src === p.src);
    });
    const mergedBuiltInPlugins = catalog.map(builtInPlugin => {
      const overwrite = overwritesOfBultInPlugins.find(
        p => p.src === builtInPlugin.src
      );

      const mergedPlugin: Plugin = {
        ...builtInPlugin,
        ...overwrite,
        active: overwrite?.active ?? builtInPlugin.activeByDefault,
      };

      return mergedPlugin;
    });

    const mergedPlugins = [...mergedBuiltInPlugins, ...userInstalledPlugins];

    this.updateStoredPlugins(mergedPlugins);
  }

  private async removeLegacyWorkboxCaches(): Promise<void> {
    if (!('caches' in window)) return;

    const cacheNames = await caches.keys();
    const legacyCacheNames = cacheNames.filter(
      cacheName =>
        /^compas-.+-precache-v2-/.test(cacheName) ||
        cacheName === 'compas-runtime-http'
    );
    await Promise.all(
      legacyCacheNames.map(cacheName => caches.delete(cacheName))
    );
  }

  protected getBuiltInPlugins(): CorePlugin[] {
    return builtinPlugins as CorePlugin[];
  }

  private addContent(plugin: Plugin): Plugin {
    const tag = this.pluginTag(plugin.src);

    const isOscdPlugin = Object.values(OscdPluginSrc).includes(plugin.src as any);
    const isCompasPlugin = Object.values(CompasPluginSrc).includes(plugin.src as any);
    if (isOscdPlugin || isCompasPlugin) {
      const tag = pluginTag(plugin.src);
      return {
        ...plugin,
        content: {
          tag,
        },
      };
    }

    if (!this.loadedPlugins.has(tag)) {
      this.loadedPlugins.add(tag);
      import(this.versionedPluginSrc(plugin.src)).then(mod => {
        customElements.define(tag, mod.default);
      });
    }
    return {
      ...plugin,
      content: {
        tag,
      },
    };
  }

  private versionedPluginSrc(src: string): string {
    const separator = src.includes('?') ? '&' : '?';
    return `${src}${separator}v=${encodeURIComponent(packageJson.version)}`;
  }

  private checkAppVersion(): void {
    const currentVersion = packageJson.version;
    const storedVersion = localStorage.getItem('appVersion');

    if (storedVersion !== currentVersion) {
      localStorage.setItem('appVersion', currentVersion);
      localStorage.removeItem('plugins');
    }
  }

  @state() private readonly loadedPlugins = new Set<string>();

  // PLUGGING INTERFACES
  @state() private readonly pluginTags = new Map<string, string>();
  /**
   * Hashes `uri` using cyrb64 analogous to
   * https://github.com/bryc/code/blob/master/jshash/experimental/cyrb53.js .
   * @returns a valid customElement tagName containing the URI hash.
   */
  private pluginTag(uri: string): string {
    if (!this.pluginTags.has(uri)) {
      const tag = pluginTag(uri);
      this.pluginTags.set(uri, tag);
    }
    return this.pluginTags.get(uri)!;
  }
}

declare global {
  interface ElementEventMap {
    'reset-plugins': CustomEvent;
    'add-external-plugin': CustomEvent<AddExternalPluginDetail>;
    'set-plugins': CustomEvent<SetPluginsDetail>;
  }
}

// HOSTING INTERFACES

export interface MenuItem {
  icon: string;
  name: string;
  src?: string;
  hint?: string;
  actionItem?: boolean;
  action?: (event: CustomEvent<ActionDetail>) => void;
  disabled?: () => boolean;
  content: ContentContext;
  kind: string;
}

export interface Validator {
  validate: () => Promise<void>;
}

export interface MenuPlugin {
  run: () => Promise<void>;
}

export function newResetPluginsEvent(): CustomEvent {
  return new CustomEvent('reset-plugins', { bubbles: true, composed: true });
}

export interface AddExternalPluginDetail {
  plugin: Omit<Plugin, 'content'>;
}

export type AddExternalPluginEvent = CustomEvent<AddExternalPluginDetail>;

export function newAddExternalPluginEvent(
  plugin: Omit<Plugin, 'content'>
): AddExternalPluginEvent {
  return new CustomEvent<AddExternalPluginDetail>('add-external-plugin', {
    bubbles: true,
    composed: true,
    detail: { plugin },
  });
}

export interface SetPluginsDetail {
  selectedPlugins: Plugin[];
}

export type SetPluginsEvent = CustomEvent<SetPluginsDetail>;

export function newSetPluginsEvent(selectedPlugins: Plugin[]): SetPluginsEvent {
  return new CustomEvent<SetPluginsDetail>('set-plugins', {
    bubbles: true,
    composed: true,
    detail: { selectedPlugins },
  });
}

export interface CompasApi {
  lNodeLibrary: {
    loadLNodeLibrary: () => Promise<Document | null>;
    lNodeLibrary: () => Document | null;
  };
}

function withoutContent<P extends Plugin | InstalledOfficialPlugin>(
  plugin: P
): P {
  return { ...plugin, content: undefined };
}

export const pluginIcons: Record<PluginKind | MenuPosition, string> = {
  editor: 'tab',
  menu: 'play_circle',
  validator: 'rule_folder',
  top: 'play_circle',
  middle: 'play_circle',
  bottom: 'play_circle',
};

const menuOrder: (PluginKind | MenuPosition)[] = [
  'editor',
  'top',
  'validator',
  'middle',
  'bottom',
];

function menuCompare(a: Plugin, b: Plugin): -1 | 0 | 1 {
  if (a.kind === b.kind && a.position === b.position) return 0;
  const earlier = menuOrder.find(kind =>
    [a.kind, b.kind, a.position, b.position].includes(kind)
  );
  return [a.kind, a.position].includes(earlier) ? -1 : 1;
}

function compareNeedsDoc(a: Plugin, b: Plugin): -1 | 0 | 1 {
  if (a.requireDoc === b.requireDoc) return 0;
  return a.requireDoc ? 1 : -1;
}
