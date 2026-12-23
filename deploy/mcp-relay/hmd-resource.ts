import { HMD_APP_HTML } from './hmd-app.js';

function shortHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

/**
 * What the relay declares, on every connection, so a host knows that it serves views: the MCP Apps
 * extension, with no settings. Without it a host may list the tools and never open their view.
 */
export const VIEWER_EXTENSION = { 'io.modelcontextprotocol/ui': {} };

/**
 * The `_meta` the viewer is listed and served with.
 *
 * `domain` names the sandbox origin the host gives the viewer, and each host has its own format
 * for it. ChatGPT takes this relay's origin. Claude accepts only a name derived from the
 * connector URL, and refuses to draw the viewer at all when it is given anything else. So it is
 * present only when the caller knows the host takes it; without it a host uses its default
 * sandbox, which suits this viewer: it holds nothing between visits and fetches nothing.
 *
 * `frameDomains` is left out, which means the same as an empty list: no frames. Claude has checks of
 * its own for a custom connector that embeds other sites, and this one has no reason to meet them.
 */
export function hmdWidgetMeta(domain?: string) {
  return {
    ui: { csp: { connectDomains: [], resourceDomains: [] }, ...(domain ? { domain } : {}) },
    'openai/widgetCSP': { connect_domains: [], resource_domains: [] },
  };
}

// A new cache key lets refreshed tool metadata fetch each new bundle. It covers the metadata
// too: a host that kept the last answer kept the domain it was refused for.
export const HMD_WIDGET_URI = `ui://widget/hmd-${shortHash(JSON.stringify(hmdWidgetMeta()) + HMD_APP_HTML)}.html`;

/** Resolve the generic viewer resource without touching a pod or user data. */
export function readHmdWidgetResource(uri: string, domain?: string) {
  // Tool metadata and resource requests do not refresh atomically. Existing chats
  // can keep an older outputTemplate after deployment, including the original
  // unversioned URI. Keep this viewer's URI family as compatibility aliases for
  // the current shell. These short hashes are cache keys, not integrity proofs.
  // The shell remains compatible with earlier structured tool results and reads
  // no user data until the authenticated host supplies that result.
  if (!/^ui:\/\/widget\/hmd(?:-[a-z0-9]{1,7})?\.html$/.test(uri)) return null;
  return {
    contents: [{
      uri,
      mimeType: 'text/html;profile=mcp-app',
      text: HMD_APP_HTML,
      _meta: hmdWidgetMeta(domain),
    }],
  };
}
