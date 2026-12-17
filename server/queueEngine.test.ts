import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { promisify } from 'util';
import { StudioStore, VIDEOS_DIR } from './store';
import { VideoQueueEngine } from './queueEngine';
import { ProviderFailureError, type VideoProviderAdapter } from './providers/types';
import { probeVideoDuration } from './videoStitcher';

const execFileAsync = promisify(execFile);

async function makeRealTestMp4(durationSec: number): Promise<Buffer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qtestclip-'));
  const out = path.join(dir, 'clip.mp4');
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=orange:s=320x180:r=24:d=${durationSec}`,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      out,
    ]);
    return fs.readFileSync(out);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function cleanupVideoFile(generationId: string) {
  const filePath = path.resolve(VIDEOS_DIR, `${generationId}.mp4`);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

test('queue engine restores 100% of reserved credits when all free providers fail and never touches Veo', async () => {
  const store = new StudioStore({ persistToDisk: false });
  store.upsertUserSession({
    uid: 'u_test_1',
    email: 'creator@example.com',
    emailVerified: true,
    displayName: 'Creator',
  });

  const failingSpacesAdapter: VideoProviderAdapter = {
    providerId: 'huggingface-spaces',
    isFree: true,
    requiresBilling: false,
    checkHealth: () => ({
      configured: true,
      operational: true,
      verified: true,
      isFree: true,
      requiresBilling: false,
      status: 'free_quota_available',
      message: 'ok',
    }),
    generateVideo: async () => {
      throw new ProviderFailureError(
        'quota_exhausted',
        'ZeroGPU quota reached for anonymous pool.',
        'huggingface-spaces'
      );
    },
  };

  const enqueued = store.enqueueGeneration({
    userId: 'u_test_1',
    mode: 'text-to-video',
    prompt: 'A golden retriever running across wet sand at sunset.',
    style: 'realistic-cinematic',
    modelId: 'ltx-video',
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
  });

  assert.equal(enqueued.credits.balance, 5); // 10 - 5 reserved
  assert.equal(enqueued.credits.reservedCredits, 5);

  const engine = new VideoQueueEngine(store, () => [failingSpacesAdapter]);
  await engine.processNext();

  const dashboard = store.getUserDashboard('u_test_1');
  assert.equal(dashboard.credits?.balance, 10); // 5 credits restored!
  assert.equal(dashboard.credits?.reservedCredits, 0);
  assert.equal(dashboard.credits?.totalSpent, 0);
  assert.equal(dashboard.generations[0].status, 'failed');
  assert.ok(
    dashboard.generations[0].errorMessage?.includes(
      'All free GPU providers are currently busy. Please try again later.'
    )
  );
  assert.equal(dashboard.generations[0].creditsRefunded, true);
  assert.ok(dashboard.transactions.some((tx) => tx.type === 'restore' && tx.amount === 5));
});

test('queue engine automatically falls back to another free open-source model and settles reserved credits on real MP4 output', async () => {
  const store = new StudioStore({ persistToDisk: false });
  store.upsertUserSession({
    uid: 'u_test_2',
    email: 'creator2@example.com',
    emailVerified: true,
    displayName: 'Creator Two',
  });

  const enqueued = store.enqueueGeneration({
    userId: 'u_test_2',
    mode: 'text-to-video',
    prompt: 'Cinematic steam locomotive crossing a misty stone viaduct at dawn.',
    style: 'realistic-cinematic',
    modelId: 'ltx-video',
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
    autoFallback: true,
  });

  let veoAttempted = false;
  const fakeMp4 = Buffer.concat([Buffer.from('ftypmp42'), Buffer.alloc(2048, 7)]);

  const engine = new VideoQueueEngine(store, (modelId) => {
    if (modelId === 'google-veo') {
      veoAttempted = true;
    }
    if (modelId === 'ltx-video') {
      return [
        {
          providerId: 'huggingface-spaces',
          isFree: true,
          requiresBilling: false,
          checkHealth: () => ({
            configured: true,
            operational: true,
            verified: true,
            isFree: true,
            requiresBilling: false,
            status: 'free_quota_available',
            message: 'ok',
          }),
          generateVideo: async () => {
            throw new ProviderFailureError(
              'quota_exhausted',
              'LTX Space busy right now.',
              'huggingface-spaces'
            );
          },
        },
      ];
    }
    if (modelId === 'wan-2.1') {
      return [
        {
          providerId: 'huggingface-spaces',
          isFree: true,
          requiresBilling: false,
          checkHealth: () => ({
            configured: true,
            operational: true,
            verified: true,
            isFree: true,
            requiresBilling: false,
            status: 'free_quota_available',
            message: 'ok',
          }),
          generateVideo: async () => ({
            videoBuffer: fakeMp4,
            mimeType: 'video/mp4',
            actualResolution: '720p',
            providerId: 'huggingface-spaces',
          }),
        },
      ];
    }
    return [];
  });

  try {
    await engine.processNext();
    const dashboard = store.getUserDashboard('u_test_2');
    const gen = dashboard.generations[0];

    assert.equal(veoAttempted, false);
    assert.equal(gen.status, 'completed');
    assert.equal(gen.modelId, 'wan-2.1');
    assert.equal(gen.fallbackUsed, true);
    assert.equal(gen.creditsSettled, true);
    assert.equal(gen.creditsRefunded, false);
    assert.equal(dashboard.credits?.balance, 5);
    assert.equal(dashboard.credits?.reservedCredits, 0);
    assert.equal(dashboard.credits?.totalSpent, 5);
    assert.ok(dashboard.transactions.some((tx) => tx.type === 'deduct' && tx.amount === -5));
  } finally {
    cleanupVideoFile(enqueued.generation.id);
  }
});

test('owner/admin requires 0 credits and bypasses credit/daily limits cleanly', async () => {
  const store = new StudioStore({ persistToDisk: false });
  const session = store.upsertUserSession({
    uid: 'owner_uid',
    email: 'adhikarygamingyt@gmail.com',
    emailVerified: true,
    displayName: 'Abir Adhikary',
  });
  assert.equal(session.user.role, 'admin');
  assert.equal(session.user.isOwner, true);
  assert.equal(session.isOwner, true);

  const initialBalance = session.credits.balance;
  const enqueued = store.enqueueGeneration({
    userId: 'owner_uid',
    mode: 'text-to-video',
    prompt: 'A serene pine forest bathed in warm morning sunbeams.',
    style: 'ultra-realistic',
    modelId: 'ltx-video',
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 4,
  });

  assert.equal(enqueued.generation.creditCost, 0);
  assert.equal(enqueued.generation.creditsReserved, false);
  assert.equal(enqueued.credits.balance, initialBalance);

  const fakeMp4 = Buffer.concat([Buffer.from('ftypmp42'), Buffer.alloc(2048, 9)]);
  const engine = new VideoQueueEngine(store, () => [
    {
      providerId: 'huggingface-spaces',
      isFree: true,
      requiresBilling: false,
      checkHealth: () => ({
        configured: true,
        operational: true,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'free_quota_available',
        message: 'ok',
      }),
      generateVideo: async () => ({
        videoBuffer: fakeMp4,
        mimeType: 'video/mp4',
        actualResolution: '720p',
        providerId: 'huggingface-spaces',
      }),
    },
  ]);

  try {
    await engine.processNext();
    const dashboard = store.getUserDashboard('owner_uid');
    assert.equal(dashboard.generations[0].status, 'completed');
    assert.equal(dashboard.credits?.balance, initialBalance);
    assert.equal(dashboard.credits?.totalSpent, 0);
    assert.ok(dashboard.transactions.some((tx) => tx.type === 'owner_bypass' && tx.amount === 0));
  } finally {
    cleanupVideoFile(enqueued.generation.id);
  }
});

test('queue engine chains multiple AI scenes and stitches a continuous 50s MP4', async () => {
  const store = new StudioStore({ persistToDisk: false });
  const session = store.upsertUserSession({
    uid: 'owner_long_uid',
    email: 'adhikarygamingyt@gmail.com',
    emailVerified: true,
    displayName: 'Abir Adhikary',
  });
  assert.equal(session.user.role, 'admin');
  assert.equal(session.isOwner, true);

  const enqueued = store.enqueueGeneration({
    userId: 'owner_long_uid',
    mode: 'text-to-video',
    prompt: 'A wide aerial tracking shot over emerald pine ridges at dawn.',
    style: 'realistic-cinematic',
    modelId: 'ltx-video',
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 50,
  });

  const clip = await makeRealTestMp4(2);
  let calls = 0;
  const engine = new VideoQueueEngine(store, () => [
    {
      providerId: 'huggingface-spaces',
      isFree: true,
      requiresBilling: false,
      checkHealth: () => ({
        configured: true,
        operational: true,
        verified: true,
        isFree: true,
        requiresBilling: false,
        status: 'free_quota_available',
        message: 'ok',
      }),
      generateVideo: async () => {
        calls += 1;
        return {
          videoBuffer: clip,
          mimeType: 'video/mp4',
          actualResolution: '720p',
          providerId: 'huggingface-spaces',
        };
      },
    },
  ]);

  try {
    await engine.processNext();
    const dashboard = store.getUserDashboard('owner_long_uid');
    const gen = dashboard.generations[0];
    assert.equal(gen.status, 'completed');
    assert.equal(gen.durationSeconds, 50);
    assert.ok((gen.totalScenes ?? 0) >= 2);
    assert.equal(gen.completedScenes, gen.totalScenes);
    assert.ok(calls >= 2, `Expected multi-scene calls, got ${calls}`);

    const outPath = path.resolve(VIDEOS_DIR, `${gen.id}.mp4`);
    const actualDuration = await probeVideoDuration(outPath);
    assert.ok(actualDuration >= 49 && actualDuration <= 51, `Expected ~50s, got ${actualDuration}`);
  } finally {
    cleanupVideoFile(enqueued.generation.id);
  }
});

test('enqueueGeneration with caller auto-initializes missing owner credit account after restart', () => {
  const store = new StudioStore({ persistToDisk: false });
  // Simulate server restart where store.users and store.user_credits are empty,
  // but an authenticated Firebase caller submits directly without calling /api/auth/session first
  const enqueued = store.enqueueGeneration({
    userId: 'restarted_owner_uid',
    caller: {
      uid: 'restarted_owner_uid',
      email: 'adhikarygamingyt@gmail.com',
      emailVerified: true,
      displayName: 'Adhikary Gaming',
    },
    mode: 'text-to-video',
    prompt: 'A realistic 3D educational train moving across misty steel tracks.',
    style: 'realistic-cinematic',
    modelId: 'ltx-video',
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 15,
  });

  assert.equal(enqueued.generation.creditCost, 0);
  assert.equal(enqueued.generation.status, 'queued');
  const dashboard = store.getUserDashboard('restarted_owner_uid');
  assert.equal(dashboard.user?.role, 'admin');
  assert.equal(dashboard.user?.isOwner, true);
  assert.ok(dashboard.credits);
});

test('queue engine retries transient busy/429 with backoff and switches to independent free mirror preserving Hindi voiceover, duration, ratio, and resolution', async () => {
  const store = new StudioStore({ persistToDisk: false });
  store.upsertUserSession({
    uid: 'owner_retry_uid',
    email: 'adhikarygamingyt@gmail.com',
    emailVerified: true,
    displayName: 'Abir Adhikary',
  });

  const promptText =
    'A realistic 3D educational train moving across steel rails. Hindi Voiceover: "क्या आपने कभी सोचा है कि ट्रेन पटरियों पर कैसे मुड़ती है?"';

  const enqueued = store.enqueueGeneration({
    userId: 'owner_retry_uid',
    mode: 'text-to-video',
    prompt: promptText,
    style: 'educational-animation',
    modelId: 'ltx-video',
    resolution: '720p',
    aspectRatio: '9:16',
    durationSeconds: 6,
  });

  let primaryAttempts = 0;
  let capturedPrompt = '';
  let capturedAspectRatio = '';
  let capturedResolution = '';
  let capturedDuration = 0;
  const fakeMp4 = Buffer.concat([Buffer.from('ftypmp42'), Buffer.alloc(2048, 5)]);

  const engine = new VideoQueueEngine(
    store,
    (modelId) => {
      if (modelId !== 'ltx-video') return [];
      return [
        {
          providerId: 'huggingface-spaces',
          isFree: true,
          requiresBilling: false,
          checkHealth: () => ({
            configured: true,
            operational: true,
            verified: true,
            isFree: true,
            requiresBilling: false,
            status: 'free_quota_available',
            message: 'ok',
          }),
          generateVideo: async () => {
            primaryAttempts += 1;
            throw new ProviderFailureError(
              'rate_limited',
              'HTTP 429 transient queue limit',
              'huggingface-spaces',
              2
            );
          },
        },
        {
          providerId: 'huggingface-spaces-mirror',
          isFree: true,
          requiresBilling: false,
          checkHealth: () => ({
            configured: true,
            operational: true,
            verified: true,
            isFree: true,
            requiresBilling: false,
            status: 'free_quota_available',
            message: 'mirror ready',
          }),
          generateVideo: async (req) => {
            capturedPrompt = req.prompt;
            capturedAspectRatio = req.aspectRatio;
            capturedResolution = req.resolution;
            capturedDuration = req.durationSeconds;
            return {
              videoBuffer: fakeMp4,
              mimeType: 'video/mp4',
              actualResolution: req.resolution,
              providerId: 'huggingface-spaces-mirror',
            };
          },
        },
      ];
    },
    { maxTransientRetries: 1, backoffBaseMs: 5 }
  );

  try {
    await engine.processNext();
    const dashboard = store.getUserDashboard('owner_retry_uid');
    const gen = dashboard.generations[0];
    assert.equal(primaryAttempts, 2); // 1 initial attempt + 1 exponential backoff retry before failover
    assert.equal(gen.status, 'completed');
    assert.equal(gen.providerId, 'huggingface-spaces-mirror');
    assert.ok(capturedPrompt.includes('Hindi Voiceover: "क्या आपने कभी सोचा है कि ट्रेन पटरियों पर कैसे मुड़ती है?"'));
    assert.equal(capturedAspectRatio, '9:16');
    assert.equal(capturedResolution, '720p');
    assert.equal(capturedDuration, 6);
  } finally {
    cleanupVideoFile(enqueued.generation.id);
  }
});



