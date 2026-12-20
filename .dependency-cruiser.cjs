// What the ESLint boundaries cannot see: which package.json declares an import, and cycles. Run per app by scripts/depcruise.mjs, because the
// `@/` alias comes from one tsconfig per run. dependency-cruiser reads the package.json closest to each file, so a package declared only in the
// root (a root devDependency, hoisted into node_modules) is still npm-no-pkg for an app that imports it
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'npm-no-pkg',
      severity: 'error',
      comment: "A package must be declared in the package.json of the app (or package) that imports it: npm installs it hoisted, so it works here and fails in a deploy that builds one app.",
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'not-to-dev-dep',
      severity: 'error',
      comment: 'App source under src ships to production: it cannot import a devDependency.',
      from: { path: '^(apps|packages)/[^/]+/src' },
      to: { dependencyTypes: ['npm-dev'], dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment: 'An import that resolves to nothing fails the build.',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'A cycle makes the load order matter. One that passes through a type-only import is not a cycle at run time (TypeScript erases it), so it is allowed.',
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
    },
    {
      name: 'no-cross-app',
      severity: 'error',
      comment: 'An app imports no other app (ESLint boundaries covers src; this covers scripts, e2e and config too).',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'packages-not-to-apps',
      severity: 'error',
      comment: 'A package knows no app.',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: ['/\\.next/', '/\\.lighthouseci/', '/playwright-report/', '/test-results/'] },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
    skipAnalysisNotInRules: true,
  },
};
