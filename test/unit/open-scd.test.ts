import { expect, fixture, html } from '@open-wc/testing';
import type { Plugin, PluginKind } from '@compas-oscd/open-scd/dist/plugin.js';

import '../mock-compas-open-scd.js';
import type { MockCompasOpenSCD } from '../mock-compas-open-scd.js';

const SHIPPED_SRC = '/oscd-plugins/validators/ValidateSchema.js';

const define = customElements.define.bind(customElements);
customElements.define = (name, constructor, options) => {
  if (!customElements.get(name)) {
    define(name, constructor, options);
  }
};

function pluginSrc(role: string): string {
  return `/test/fixtures/customer-plugin.js?role=${role}`;
}

function customerFile(): unknown {
  return {
    menu: [
      {
        name: 'Customer menu',
        src: pluginSrc('menu'),
        icon: 'star',
        active: true,
        position: 'top',
        requireDoc: false,
      },
      {
        name: 'Numbered',
        src: pluginSrc('numbered'),
        active: true,
        position: 2,
      },
      {
        name: 'Shipped',
        src: SHIPPED_SRC,
        active: false,
      },
      { src: pluginSrc('missing-name'), active: true },
      { name: '', src: pluginSrc('empty-name'), active: true },
      { name: 'No source', active: true },
      null,
    ],
    editor: [
      {
        name: 'Customer editor',
        src: pluginSrc('editor'),
        icon: 'edit',
        active: true,
        requireDoc: true,
        position: 'top',
      },
    ],
    validator: [
      {
        name: 'Customer validator',
        src: pluginSrc('validator'),
        icon: 'rule',
        active: false,
      },
      { name: 'Default off', src: pluginSrc('default-off') },
    ],
  };
}

function bySrc(plugins: Plugin[], src: string): Plugin | undefined {
  return plugins.find(plugin => plugin.src === src);
}

function configurePlugin(
  name: string,
  kind: PluginKind,
  config: Plugin | null
): CustomEvent {
  return new CustomEvent('oscd-configure-plugin', {
    bubbles: true,
    composed: true,
    detail: { name, kind, config },
  });
}

describe('OpenSCD customer plugins', () => {
  const originalFetch = window.fetch.bind(window);
  const originalWarn = console.warn.bind(console);
  const warnings: unknown[][] = [];
  let customerFetches = 0;
  let customerHandler: () => Promise<Response> = async () =>
    new Response(null, { status: 404 });

  function keepLoadedActive(event: Event): void {
    event.stopImmediatePropagation();
  }

  function requestUrl(input: RequestInfo): string {
    if (typeof input === 'string') {
      return input;
    }
    return input.url;
  }

  beforeEach(() => {
    localStorage.clear();
    customerFetches = 0;
    warnings.length = 0;
    customerHandler = async () => new Response(null, { status: 404 });
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    window.addEventListener('set-plugins', keepLoadedActive, true);
    window.fetch = (async (input: RequestInfo, init?: RequestInit) => {
      const url = requestUrl(input);
      if (url.includes('/conf/customer-plugins.json')) {
        customerFetches += 1;
        return customerHandler();
      }
      if (url.endsWith('/empty-doc')) {
        return new Response('', { status: 200 });
      }
      return originalFetch(input, init);
    }) as typeof window.fetch;
  });

  afterEach(async () => {
    window.removeEventListener('set-plugins', keepLoadedActive, true);
    window.fetch = originalFetch;
    console.warn = originalWarn;
    localStorage.clear();
    const keys = await caches.keys();
    await Promise.all(keys.map(key => caches.delete(key)));
  });

  async function mount(
    plugins?: Record<string, unknown>
  ): Promise<MockCompasOpenSCD> {
    const element = plugins
      ? ((await fixture(
          html`<mock-compas-open-scd
            .plugins=${plugins}
          ></mock-compas-open-scd>`
        )) as MockCompasOpenSCD)
      : ((await fixture(
          html`<mock-compas-open-scd></mock-compas-open-scd>`
        )) as MockCompasOpenSCD);
    await element.updateComplete;
    for (
      let attempt = 0;
      attempt < 40 && (element.storedPlugins?.length ?? 0) === 0;
      attempt += 1
    ) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return element;
  }

  function invalidWarnings(): unknown[][] {
    return warnings.filter(args =>
      String(args[0]).includes('Invalid /conf/customer-plugins.json')
    );
  }

  it('appends customer plugins and skips shipped or incomplete entries', async () => {
    await caches.open('compas-demo-precache-v2-1');
    await caches.open('compas-runtime-http');
    await caches.open('keep-me');
    customerHandler = async () =>
      new Response(JSON.stringify(customerFile()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    const element = await mount();
    const menu = bySrc(element.storedPlugins, pluginSrc('menu'));
    const numbered = bySrc(element.storedPlugins, pluginSrc('numbered'));
    const editor = bySrc(element.storedPlugins, pluginSrc('editor'));
    const validator = bySrc(element.storedPlugins, pluginSrc('validator'));
    const defaultOff = bySrc(element.storedPlugins, pluginSrc('default-off'));
    const cacheNames = await caches.keys();

    expect(menu).to.include({
      kind: 'menu',
      position: 'top',
      active: true,
      activeByDefault: true,
      requireDoc: false,
      icon: 'star',
    });
    expect(numbered).to.include({
      kind: 'menu',
      active: true,
      activeByDefault: true,
    });
    expect(numbered?.position).to.equal(undefined);
    expect(editor).to.include({
      kind: 'editor',
      active: true,
      activeByDefault: true,
      requireDoc: true,
    });
    expect(editor?.position).to.equal(undefined);
    expect(validator).to.include({
      kind: 'validator',
      active: false,
      activeByDefault: false,
    });
    expect(defaultOff).to.include({ active: false, activeByDefault: false });
    expect(
      element.storedPlugins.filter(plugin => plugin.src === SHIPPED_SRC)
    ).to.have.lengthOf(1);
    expect(bySrc(element.storedPlugins, pluginSrc('missing-name'))).to.equal(
      undefined
    );
    expect(bySrc(element.storedPlugins, pluginSrc('empty-name'))).to.equal(
      undefined
    );
    expect(cacheNames).to.not.include('compas-demo-precache-v2-1');
    expect(cacheNames).to.not.include('compas-runtime-http');
    expect(cacheNames).to.include('keep-me');
    expect(invalidWarnings()).to.have.lengthOf(0);
  });

  it('keeps a stored active flag and restores the file default on reset', async () => {
    customerHandler = async () =>
      new Response(JSON.stringify(customerFile()), { status: 200 });
    await mount();

    const stored = JSON.parse(
      localStorage.getItem('plugins') ?? '[]'
    ) as Plugin[];
    const storedEditor = stored.find(
      plugin => plugin.src === pluginSrc('editor')
    );
    storedEditor!.active = false;
    localStorage.setItem('plugins', JSON.stringify(stored));

    const element = await mount();
    expect(bySrc(element.storedPlugins, pluginSrc('editor'))).to.include({
      active: false,
    });

    element.dispatchEvent(
      new CustomEvent('reset-plugins', { bubbles: true, composed: true })
    );
    await element.updateComplete;
    expect(bySrc(element.storedPlugins, pluginSrc('editor'))).to.include({
      active: true,
    });
  });

  it('keeps a stored plugin that the file no longer lists', async () => {
    customerHandler = async () =>
      new Response(JSON.stringify(customerFile()), { status: 200 });
    await mount();
    const stored = JSON.parse(
      localStorage.getItem('plugins') ?? '[]'
    ) as Plugin[];
    stored.push({
      name: 'Installed',
      src: pluginSrc('installed'),
      kind: 'menu',
      active: true,
      activeByDefault: false,
    });
    localStorage.setItem('plugins', JSON.stringify(stored));
    localStorage.setItem('appVersion', localStorage.getItem('appVersion') ?? '');

    customerHandler = async () =>
      new Response(JSON.stringify({ menu: [], editor: [], validator: [] }), {
        status: 200,
      });
    const element = await mount();
    expect(bySrc(element.storedPlugins, pluginSrc('installed'))).to.include({
      active: true,
      kind: 'menu',
    });
    expect(bySrc(element.storedPlugins, pluginSrc('editor'))).to.include({
      active: true,
    });
  });

  it('drops the stored list when the app version changes', async () => {
    localStorage.setItem('appVersion', '0.0.0');
    localStorage.setItem(
      'plugins',
      JSON.stringify([
        {
          name: 'Old',
          src: pluginSrc('old'),
          kind: 'menu',
          active: true,
          activeByDefault: false,
        },
      ])
    );
    customerHandler = async () =>
      new Response(JSON.stringify({ menu: [], editor: [], validator: [] }), {
        status: 200,
      });

    const element = await mount();
    expect(bySrc(element.storedPlugins, pluginSrc('old'))).to.equal(undefined);
    expect(localStorage.getItem('appVersion')).to.not.equal('0.0.0');
    expect(invalidWarnings()).to.have.lengthOf(0);
  });

  it('does not read the file when plugins is set from outside', async () => {
    customerHandler = async () =>
      new Response(
        JSON.stringify({
          editor: [
            {
              name: 'From file',
              src: pluginSrc('from-file'),
              active: true,
            },
          ],
        }),
        { status: 200 }
      );
    const element = await mount({
      menu: [
        {
          name: 'External menu',
          src: pluginSrc('external'),
          activeByDefault: true,
          position: 'middle',
        },
      ],
      editor: [],
    });

    expect(customerFetches).to.equal(0);
    expect(bySrc(element.storedPlugins, pluginSrc('external'))).to.include({
      kind: 'menu',
      position: 'middle',
      active: true,
      activeByDefault: true,
    });
    expect(bySrc(element.storedPlugins, pluginSrc('from-file'))).to.equal(
      undefined
    );
  });

  it('leaves the built-in list when the file is missing or not ok', async () => {
    customerHandler = () => Promise.reject(new TypeError('offline'));
    const offline = await mount();
    expect(bySrc(offline.storedPlugins, pluginSrc('editor'))).to.equal(
      undefined
    );
    expect(invalidWarnings()).to.have.lengthOf(0);

    customerHandler = async () => new Response('missing', { status: 404 });
    const missing = await mount();
    expect(bySrc(missing.storedPlugins, pluginSrc('editor'))).to.equal(
      undefined
    );
    expect(invalidWarnings()).to.have.lengthOf(0);
  });

  it('warns and keeps the built-in list for invalid JSON or a bad shape', async () => {
    customerHandler = async () => new Response('{', { status: 200 });
    await mount();
    expect(invalidWarnings()).to.have.lengthOf(1);

    warnings.length = 0;
    customerHandler = async () => new Response('[]', { status: 200 });
    await mount();
    expect(invalidWarnings()).to.have.lengthOf(1);

    warnings.length = 0;
    customerHandler = async () => new Response('null', { status: 200 });
    await mount();
    expect(invalidWarnings()).to.have.lengthOf(1);

    warnings.length = 0;
    customerHandler = async () =>
      new Response(
        JSON.stringify({ menu: 'nope', editor: [], validator: [] }),
        {
          status: 200,
        }
      );
    const element = await mount();
    expect(invalidWarnings()).to.have.lengthOf(1);
    expect(bySrc(element.storedPlugins, pluginSrc('editor'))).to.equal(
      undefined
    );
  });

  it('treats a missing list as empty', async () => {
    customerHandler = async () =>
      new Response(
        JSON.stringify({
          editor: [
            {
              name: 'Only editor',
              src: pluginSrc('only-editor'),
              active: true,
            },
          ],
        }),
        { status: 200 }
      );
    const element = await mount();
    expect(bySrc(element.storedPlugins, pluginSrc('only-editor'))).to.include({
      kind: 'editor',
      active: true,
    });
  });

  function whenLoaded(element: MockCompasOpenSCD): Promise<void> {
    return new Promise(resolve => {
      element.addEventListener(
        'pending-state',
        (event: Event) => {
          void (
            event as CustomEvent<{ promise: Promise<void> }>
          ).detail.promise.then(() => resolve());
        },
        { once: true }
      );
    });
  }

  it('loads a document from a URL and ignores an empty body', async () => {
    const element = await mount();
    const opened: string[] = [];
    element.addEventListener('open-doc', (event: Event) => {
      opened.push((event as CustomEvent<{ docName: string }>).detail.docName);
    });

    const empty = whenLoaded(element);
    element.src = '/empty-doc';
    await empty;
    expect(opened).to.eql([]);

    const blobUrl = URL.createObjectURL(
      new Blob(['<SCL></SCL>'], { type: 'application/xml' })
    );
    const revoked: string[] = [];
    const originalRevoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url);
      originalRevoke(url);
    };
    const blob = whenLoaded(element);
    element.src = blobUrl;
    await blob;
    URL.revokeObjectURL = originalRevoke;
    expect(opened).to.eql([blobUrl]);
    expect(revoked).to.eql([blobUrl]);

    const file = whenLoaded(element);
    element.src = '/test/testfiles/valid2007B4.scd';
    await file;
    expect(opened).to.include('/test/testfiles/valid2007B4.scd');
  });

  it('adds, changes, and removes plugins and rejects an empty change', async () => {
    const element = await mount();
    const extra: Plugin = {
      name: 'Extra',
      src: pluginSrc('extra'),
      kind: 'menu',
      active: true,
      activeByDefault: false,
      icon: 'star',
    };

    element.handleAddExternalPlugin(
      new CustomEvent('add-external-plugin', {
        detail: { plugin: extra },
      })
    );
    expect(bySrc(element.storedPlugins, extra.src)).to.include({
      icon: 'star',
    });

    element.handleConfigurationPluginEvent(
      configurePlugin('Extra', 'menu', { ...extra, icon: 'edit' })
    );
    expect(bySrc(element.storedPlugins, extra.src)).to.include({
      icon: 'edit',
    });

    element.handleConfigurationPluginEvent(
      configurePlugin('Extra', 'menu', null)
    );
    expect(bySrc(element.storedPlugins, extra.src)).to.equal(undefined);

    const logs: string[] = [];
    element.addEventListener('log', (event: Event) => {
      logs.push((event as CustomEvent<{ title: string }>).detail.title);
    });
    element.handleConfigurationPluginEvent(
      configurePlugin('Missing', 'menu', null)
    );
    expect(logs).to.eql(['Invalid plugin configuration event']);
  });

  it('updates the active flags from the set-plugins event', async () => {
    customerHandler = async () =>
      new Response(JSON.stringify(customerFile()), { status: 200 });
    const element = await mount();
    await element.updateComplete;
    const editor = bySrc(element.storedPlugins, pluginSrc('editor'));
    window.removeEventListener('set-plugins', keepLoadedActive, true);
    element.layout.dispatchEvent(
      new CustomEvent('set-plugins', {
        bubbles: true,
        composed: true,
        detail: { selectedPlugins: editor ? [editor] : [] },
      })
    );
    await element.updateComplete;

    expect(bySrc(element.storedPlugins, pluginSrc('editor'))).to.include({
      active: true,
    });
    expect(
      element.storedPlugins.some(
        plugin => plugin.src === SHIPPED_SRC && plugin.active === false
      )
    ).to.equal(true);
  });

  it('exposes locale, docs, and clears subscriptions on disconnect', async () => {
    const element = await mount();
    expect(element.locale).to.be.a('string');
    expect(element.docs).to.eql({});

    const doc = new DOMParser().parseFromString('<SCL/>', 'application/xml');
    element.doc = doc;
    element.docName = 'demo.scd';
    expect(element.docs).to.eql({ 'demo.scd': doc });

    const OriginalWebSocket = window.WebSocket;
    window.WebSocket = class {
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      constructor() {
        queueMicrotask(() => this.onerror?.());
      }
      close(): void {
        this.onclose?.();
      }
      send(): void {
        /* unused */
      }
    } as unknown as typeof WebSocket;
    const library = await element.compasApi.lNodeLibrary.loadLNodeLibrary();
    window.WebSocket = OriginalWebSocket;
    expect(library).to.equal(null);
    expect(element.compasApi.lNodeLibrary.lNodeLibrary()).to.equal(null);

    element.remove();
    expect(element.isConnected).to.equal(false);
  });
});
