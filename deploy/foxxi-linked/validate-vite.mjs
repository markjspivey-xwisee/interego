const exactOrigin = (s) => {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.origin === s;
  } catch { return false; }
};
const stage = process.env.VITE_FOXXI_LINKED_CHAT;
const provider = process.env.VITE_FOXXI_LINKED_PROVIDER_ORIGIN || '';
const legacy = process.env.VITE_FOXXI_PROTECTED_CITATION_BRIDGE || '';
const native = process.env.VITE_FOXXI_NATIVE_CITATION_ORIGIN || '';
const bridge = process.env.VITE_FOXXI_BRIDGE_URL || '';

if (native) {
  // Native-only builds have no chat or alternate destination. The host is
  // interpolated into the server config, so accept only canonical DNS labels.
  if (stage !== '0' || provider || legacy || (bridge && bridge !== native) || !exactOrigin(native)) process.exit(1);
  const { hostname, host, port } = new URL(native);
  const labels = hostname.split('.');
  if (!labels.includes('qa') || /(?:^|\.)(?:xwisee\.com|ai\.studio|invalid)$/.test(hostname) ||
      port === '0' || hostname.length > 253 || labels.length < 2 ||
      !labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) process.exit(1);
  process.stdout.write(host);
} else if ((stage !== '0' && stage !== '1') ||
           (stage === '0' && (provider || legacy)) ||
           (stage === '1' && (!exactOrigin(provider) || (legacy && !exactOrigin(legacy))))) {
  process.exit(1);
}
