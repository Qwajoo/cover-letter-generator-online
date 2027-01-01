// No public enrollment. Test access requires an explicitly provisioned bearer
// cookie, compared by digest to an operator-maintained allowlist.
import { cookieValue, sha256Hex } from './util.mjs';
export function previewOrigin(request) {
  return new URL(request.url).origin;
}
export async function tester(request, env) {
  if (env.PAYMENT_KEY_MODE !== 'test') return false;
  const token = cookieValue(request, '__Host-preview-access');
  if (!token || token.length < 32 || !env.PREVIEW_TESTER_HASHES) return false;
  const hash = await sha256Hex(token);
  return env.PREVIEW_TESTER_HASHES.split(',').includes(hash);
}
