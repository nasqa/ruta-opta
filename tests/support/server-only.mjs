import { registerHooks } from 'node:module';

// 'server-only' throws unless the bundler resolves it under the react-server condition, which Node does not. A test that loads a server.ts
// gets the empty module Next would have given the server bundle
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === 'server-only' ? { url: 'data:text/javascript,export {}', format: 'module', shortCircuit: true } : nextResolve(specifier, context),
});
