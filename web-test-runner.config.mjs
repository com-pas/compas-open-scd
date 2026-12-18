// import { playwrightLauncher } from '@web/test-runner-playwright';
import { esbuildPlugin } from '@web/dev-server-esbuild';
import fs from 'fs';
import path from 'path';
import process from 'process';

export default /** @type {import("@web/test-runner").TestRunnerConfig} */ ({
  /** we run test directly on TypeScript files */
  plugins: [
    {
      // panzoom is CommonJS. The browser rejects its default import from
      // SingleLineDiagram.js, so any test that loads OpenSCD fails to import.
      name: 'panzoom-esm',
      resolveImport({ source }) {
        if (source === 'panzoom') {
          return '/test/fixtures/panzoom.js';
        }
      },
    },
    esbuildPlugin({ ts: true, json: true }),
    {
      // esbuild 0.12 rewrites .json into a module. scl-lib fetches nsd.json
      // and parses it with response.json(), so that file must stay raw JSON.
      name: 'raw-nsd-json',
      transform(context) {
        if (!context.path.endsWith('/foundation/nsd.json')) {
          return;
        }
        const filePath = path.join(
          process.cwd(),
          decodeURIComponent(context.path).replace(/^[/\\]/, '')
        );
        return fs.readFileSync(filePath, 'utf8');
      },
    },
  ],

  /** Resolve bare module imports */
  nodeResolve: {
    moduleDirectories: [path.join(process.cwd(), '..', 'openscd',  'node_modules')],
  },

  /** filter browser logs
   * Plugins have a fix URL and do not fit to the file structure in test environment.
   * Creating open-scd in the tests leads to error in the browser log - we had to disable the browser log
   */
  browserLogs: false,

  coverageConfig: {
    include: ['src/**/*.ts'],
    exclude: ['**/node_modules/**'],
  },

  /** specify groups for unit and integrations tests
   * hint: no --group definition runs all groups
   */
  groups: [
    {
      name: 'unit',
      files: [
        'test/unit/compas/*.test.ts',
        'test/unit/compas-editors/**/*.test.ts',
        'test/unit/compas-services/*.test.ts',
        'test/unit/compas-wizards/*.test.ts',
        'test/unit/Plugging.test.ts',
        'test/unit/open-scd.test.ts',
      ],
    },
    {
      name: 'integration',
      files: [
        'test/integration/compas/*.test.ts',
        'test/integration/compas-editors/*.test.ts',
      ],
    },
  ],

  testFramework: {
    config: {
      timeout: '5000',
    },
  },

  /** Compile JS for older browsers. Requires @web/dev-server-esbuild plugin */
  // esbuildTarget: 'auto',

  /** Amount of browsers to run concurrently */
  // concurrentBrowsers: 2,

  /** Amount of test files per browser to test concurrently */
  // concurrency: 1,

  /** Browsers to run tests on */
  // browsers: [
  //   playwrightLauncher({ product: 'chromium' }),
  //   playwrightLauncher({ product: 'firefox' }),
  //   playwrightLauncher({ product: 'webkit' }),
  // ],

  // See documentation for all available options
});
