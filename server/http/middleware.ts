import type { Connect, Plugin } from "vite";

/** A plugin that adds one request handler to both the dev and the preview server. */
export const middlewarePlugin = (name: string, handler: Connect.NextHandleFunction): Plugin => ({
  name,
  configureServer: (server) => void server.middlewares.use(handler),
  configurePreviewServer: (server) => void server.middlewares.use(handler),
});

/** Whether a relay's `hp` parameter is a plain host[:port], with no path or credentials to smuggle in. */
export const isHostPort = (hp: string): boolean => /^[\w.-]+(:\d{1,5})?$/.test(hp);
