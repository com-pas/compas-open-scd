// (@web/test-runner): open-scd.ts imports '../package.json' as ESM, keep other .json files raw for fetch().json().
export default await fetch('/package.json').then(response => response.json());
