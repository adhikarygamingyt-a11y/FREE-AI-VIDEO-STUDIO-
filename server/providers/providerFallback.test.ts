import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearHfTokenValidationCache,
  parseRetryAfterSeconds,
  verifyHfTokenLive,
} from './hfTokenValidator';
import {
  HuggingFaceSpacesAdapter,
  PRIMARY_SPACE_ROUTES,
} from './huggingFaceSpacesAdapter';
import { HuggingFaceVideoAdapter } from './huggingFaceAdapter';

test('parseRetryAfterSeconds parses HTTP Retry-After headers and ZeroGPU wait messages accurately', () => {
  const h1 = new Headers({ 'retry-after': '42' });
  assert.equal(parseRetryAfterSeconds(h1), 42);

  assert.equal(parseRetryAfterSeconds(null, 'ZeroGPU quota exceeded. Try again in 1m 30s.'), 90);
  assert.equal(parseRetryAfterSeconds(null, 'Please wait 25 seconds before retrying.'), 25);
});

test('HuggingFaceSpacesAdapter never claims Free Quota Available before live probe and isolates Space cooldowns per Space', () => {
  const adapter = new HuggingFaceSpacesAdapter({
    providerId: 'huggingface-spaces',
    routes: PRIMARY_SPACE_ROUTES,
  });

  // Unverified before live HTTP check -> MUST report busy (never free_quota_available)
  const initialLtx = adapter.checkHealth('ltx-video', 'text-to-video');
  assert.notEqual(initialLtx.status, 'free_quota_available');
  assert.equal(initialLtx.verified, false);
  assert.equal(initialLtx.status, 'busy');

  // Cooldown on one Space does NOT poison another model Space
  adapter.setSpaceCooldown('Lightricks/ltx-video-distilled', 120, 'quota_exhausted', 'LTX ZeroGPU exhausted');
  // Seed Space cache as if live check confirmed RUNNING
  const cache = (adapter as unknown as { spaceCache: Map<string, { running: boolean; checkedAtMs: number; stage: string }> }).spaceCache;
  cache.set('Lightricks/ltx-video-distilled', { running: true, checkedAtMs: Date.now(), stage: 'RUNNING' });
  cache.set('fffiloni/Wan2.1', { running: true, checkedAtMs: Date.now(), stage: 'RUNNING' });

  const ltxHealth = adapter.checkHealth('ltx-video', 'text-to-video');
  assert.equal(ltxHealth.status, 'quota_exhausted');
  assert.equal(ltxHealth.operational, false);
  assert.ok((ltxHealth.retryAfterSeconds ?? 0) > 100);

  const wanHealth = adapter.checkHealth('wan-2.1', 'text-to-video');
  assert.equal(wanHealth.status, 'free_quota_available');
  assert.equal(wanHealth.operational, true);
  assert.equal(wanHealth.verified, true);
});

test('verifyHfTokenLive rejects invalid HF_TOKEN (401) and never blindly assumes quota', async () => {
  clearHfTokenValidationCache();
  const invalidCheck = await verifyHfTokenLive({
    force: true,
    tokenOverride: 'hf_invalid_token_example',
    fetchImpl: async () => new Response('Unauthorized', { status: 401 }),
  });
  assert.equal(invalidCheck.valid, false);
  assert.equal(invalidCheck.status, 'invalid');

  clearHfTokenValidationCache();
  const validCheck = await verifyHfTokenLive({
    force: true,
    tokenOverride: 'hf_valid_token_example',
    fetchImpl: async () =>
      new Response(JSON.stringify({ name: 'test_creator' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  });
  assert.equal(validCheck.valid, true);
  assert.equal(validCheck.status, 'valid');
  assert.equal(validCheck.username, 'test_creator');

  // Missing HF_TOKEN on serverless adapter always reports api_key_required
  const prev = process.env.HF_TOKEN;
  delete process.env.HF_TOKEN;
  try {
    const hfAdapter = new HuggingFaceVideoAdapter();
    assert.equal(hfAdapter.checkHealth().status, 'api_key_required');
  } finally {
    if (prev !== undefined) process.env.HF_TOKEN = prev;
  }
});
