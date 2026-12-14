// SPDX-FileCopyrightText: 2026 BearingPoint GmbH
//
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import test from 'node:test';
import { assetDest, destFromUrl, parseArgs, resolveAssetUrl } from './manage-plugins.js';

const ITEMS =
  'https://dev.azure.com/ORG/PROJECT/_apis/git/repositories/REPO/items' +
  '?path=/plugins/index.js&versionDescriptor.version=develop' +
  '&versionDescriptor.versionType=branch&api-version=7.1';

test('destFromUrl keeps GitHub contents paths on the repository', () => {
  assert.equal(
    destFromUrl('https://api.github.com/repos/OWNER/REPO/contents/plugins/index.js?ref=develop'),
    'REPO/plugins/index.js',
  );
  assert.equal(
    destFromUrl('https://github.example/api/v3/repos/OWNER/REPO/contents/plugins/index.js'),
    'REPO/plugins/index.js',
  );
});

test('destFromUrl reads Azure path and prefers subPath', () => {
  assert.equal(destFromUrl(ITEMS), 'REPO/plugins/index.js');
  assert.equal(
    destFromUrl(
      'https://azure.example/collection/_apis/git/repositories/REPO/items?subPath=/plugins/index.js',
    ),
    'REPO/plugins/index.js',
  );
  const both = new URL(ITEMS);
  both.searchParams.set('subPath', '/other/app.js');
  assert.equal(destFromUrl(both.href), 'REPO/other/app.js');
});

test('destFromUrl uses subPath without a repository prefix for artifact URLs', () => {
  assert.equal(
    destFromUrl(
      'https://dev.azure.com/ORG/PROJECT/_apis/build/builds/12345/artifacts' +
        '?artifactName=plugin-snapshot&format=file&subPath=/oscd-publisher/index.js&api-version=7.1',
    ),
    'oscd-publisher/index.js',
  );
});

test('destFromUrl falls back to the URL path', () => {
  assert.equal(
    destFromUrl('https://example.com/path/to/plugin.js'),
    'path/to/plugin.js',
  );
  assert.equal(destFromUrl('https://dev.azure.com/ORG/PROJECT/not-an-api'), null);
});

test('resolveAssetUrl resolves sibling and parent paths against the URL', () => {
  const src =
    'https://transnetbw-openscd.github.io/oscd-transnetbw-plugins/auto-doc/1.19.0/index.js';
  assert.equal(
    resolveAssetUrl(src, 'bare.css'),
    'https://transnetbw-openscd.github.io/oscd-transnetbw-plugins/auto-doc/1.19.0/bare.css',
  );
  assert.equal(
    resolveAssetUrl(src, '../foundation/nsd.json'),
    'https://transnetbw-openscd.github.io/oscd-transnetbw-plugins/auto-doc/foundation/nsd.json',
  );
});

test('resolveAssetUrl rewrites only the first Azure file query parameter', () => {
  const style = new URL(resolveAssetUrl(ITEMS, 'style.css'));
  assert.equal(style.searchParams.get('path'), '/plugins/style.css');
  assert.equal(style.searchParams.get('versionDescriptor.version'), 'develop');
  assert.equal(style.searchParams.get('api-version'), '7.1');

  const parent = new URL(resolveAssetUrl(ITEMS, '../foundation/nsd.json'));
  assert.equal(parent.searchParams.get('path'), '/foundation/nsd.json');

  const both = new URL(ITEMS);
  both.searchParams.set('subPath', '/oscd-publisher/index.js');
  const resolved = new URL(resolveAssetUrl(both.href, 'style.css'));
  assert.equal(resolved.searchParams.get('subPath'), '/oscd-publisher/style.css');
  assert.equal(resolved.searchParams.get('path'), '/plugins/index.js');
});

test('resolveAssetUrl skips an empty subPath and uses path', () => {
  const url = new URL(ITEMS);
  url.searchParams.set('subPath', '');
  const resolved = new URL(resolveAssetUrl(url.href, 'style.css'));
  assert.equal(resolved.searchParams.get('path'), '/plugins/style.css');
  assert.equal(resolved.searchParams.get('subPath'), '');
});

test('assetDest mirrors the relative path and rejects escapes', () => {
  assert.equal(
    assetDest('oscd-transnetbw-plugins/auto-doc/index.js', 'bare.css'),
    'oscd-transnetbw-plugins/auto-doc/bare.css',
  );
  assert.equal(
    assetDest('oscd-transnetbw-plugins/auto-doc/index.js', '../foundation/nsd.json'),
    'oscd-transnetbw-plugins/foundation/nsd.json',
  );
  assert.equal(
    assetDest('oscd-transnetbw-plugins/auto-doc/index.js', '../../../outside.json'),
    null,
  );
  assert.equal(assetDest('plugin/index.js', '/abs.css'), null);
  assert.equal(resolveAssetUrl(ITEMS, 'https://evil.example/x.js'), null);
});

test('parseArgs keeps every repeated --asset value', () => {
  const args = parseArgs([
    'add',
    '--name', 'communication-explorer',
    '--url', 'https://example.com/plugin/index.js',
    '--asset', 'bare.css',
    '--asset', 'fonts.css',
  ]);
  assert.deepEqual(args.assets, ['bare.css', 'fonts.css']);
  assert.deepEqual(
    parseArgs(['update', '--name', 'communication-explorer', '--asset', 'theme.css']).assets,
    ['theme.css'],
  );
  assert.deepEqual(parseArgs(['download']).assets, []);
});
