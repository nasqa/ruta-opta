import { registerHooks } from 'node:module';

// next-intl/server reads the request's locale and messages from Next's request context, which Node does not have. A test that builds a message
// through it gets a translator that answers with the key, so what it checks is the code around the copy
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === 'next-intl/server'
      ? { url: 'data:text/javascript,export const getTranslations = async () => (key) => key', format: 'module', shortCircuit: true }
      : nextResolve(specifier, context),
});
