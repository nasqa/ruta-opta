---
name: extract-to-package
description: Promote code to packages/<domain> when the second app needs it.
---

# Extract to package

1. Ask Santiago for approval. State the code, both apps and the package name.
2. Create `packages/<domain>/` with a `package.json` named `@ruta-opta/<domain>`, `private: true`, and one `exports` entry per entry point (`./schema`, `./server`, `./ui`) pointing at TypeScript source (just-in-time, no build).
3. Use internal `#` imports inside the package. No project references.
4. Move the code with `git mv`. Named exports only.
5. Declare `"@ruta-opta/<domain>": "*"` in the `package.json` of each app that imports it.
6. dependency-cruiser already runs in `npm run lint` (`npm run deps`) and covers `packages/*`: it fails if a package imports an app, or an app imports an npm package it does not declare. Check that it also catches an app importing `packages/<domain>` without declaring it, and add a probe to `tests/dependency-cruiser.test.mjs` if it does not.
7. Add `packages/<domain>` to the Netlify `ignore` of every app that depends on it.
8. Run `npm install`, then `npm run check` and `npm run build`.
