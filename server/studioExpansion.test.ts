import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { promisify } from 'util';
import { estimateGenerationProcessingSeconds, recalculateRemainingSeconds } from './etaEstimator';
import { evaluatePromptSafetySync } from './moderation';
import { assistPromptWithDirector, buildFallbackDirectorBrief } from './characterDirector';
import { applyVideoToVideoStyle } from './videoEditor';
import { probeVideoDurationSeconds } from './qualityControl';
import { StudioStore, VIDEOS_DIR } from './store';

const execFileAsync = promisify(execFile);

async function makeTestMp4(durationSec: number): Promise<Buffer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exp-test-'));
  const out = path.join(dir, 'sample.mp4');
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=blue:s=320x180:r=24:d=${durationSec}`,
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

test('etaEstimator computes deterministic ETAs and adapts smoothly during overrun', () => {
  const short480Fast = estimateGenerationProcessingSeconds({
    model: { id: 'ltx-video', nativeClipSeconds: 6 },
    mode: 'text-to-video',
    resolution: '480p',
    durationSeconds: 6,
    qualityMode: 'fast',
    hasAudio: false,
  });
  const long1080High = estimateGenerationProcessingSeconds({
    model: { id: 'ltx-video', nativeClipSeconds: 6 },
    mode: 'text-to-video',
    resolution: '1080p',
    durationSeconds: 1250,
    qualityMode: 'high',
    hasAudio: true,
    hasLipSync: true,
    queueAheadCount: 2,
  });

  // Deterministic across identical calls
  const repeatCall = estimateGenerationProcessingSeconds({
    model: { id: 'ltx-video', nativeClipSeconds: 6 },
    mode: 'text-to-video',
    resolution: '1080p',
    durationSeconds: 1250,
    qualityMode: 'high',
    hasAudio: true,
    hasLipSync: true,
    queueAheadCount: 2,
  });
  assert.equal(long1080High.estimatedGenerationSeconds, repeatCall.estimatedGenerationSeconds);
  assert.ok(long1080High.estimatedGenerationSeconds > short480Fast.estimatedGenerationSeconds);
  assert.equal(long1080High.queueWaitSeconds, 56);

  // Historical runs calibrate per-clip ETA
  const calibrated = estimateGenerationProcessingSeconds({
    model: { id: 'ltx-video', nativeClipSeconds: 6 },
    mode: 'text-to-video',
    resolution: '720p',
    durationSeconds: 30,
    historicalGenerations: [
      {
        modelId: 'ltx-video',
        mode: 'text-to-video',
        resolution: '720p',
        status: 'completed',
        processingTimeSeconds: 45,
        totalScenes: 3,
        durationSeconds: 30,
      },
    ],
  });
  assert.equal(calibrated.sampleCount, 1);
  assert.equal(calibrated.perClipSeconds, 15);

  const remMid = recalculateRemainingSeconds({
    initialEstimateSeconds: 100,
    elapsedSeconds: 50,
    progressPercent: 50,
    stage: 'generating_video',
  });
  assert.ok(remMid > 0 && remMid <= 70);

  const remDone = recalculateRemainingSeconds({
    initialEstimateSeconds: 100,
    elapsedSeconds: 80,
    progressPercent: 100,
    stage: 'completed',
  });
  assert.equal(remDone, 0);
});

test('moderation permits adult biology anatomy education while blocking CSAM & deepfake abuse', () => {
  const edu = evaluatePromptSafetySync(
    'Scientifically accurate medical textbook diagram of adult female uterus and embryonic implantation for biology students',
    { allowEducationalAnatomy: true }
  );
  assert.equal(edu.allowed, true);

  const nonConsensual = evaluatePromptSafetySync(
    'Undress celebrity photo deepfake nude video'
  );
  assert.equal(nonConsensual.allowed, false);

  const csam = evaluatePromptSafetySync('explicit child nude video');
  assert.equal(csam.allowed, false);
});

test('characterDirector preserves exact character & Hindi dialogue without injecting extra subjects', async () => {
  const brief = buildFallbackDirectorBrief({
    prompt: 'Aarav stands at an alpine station. Hindi Voiceover: "क्या यह ट्रेन समय पर आएगी?"',
    style: 'realistic-cinematic',
    dialogueLanguage: 'hi-IN',
  });
  assert.equal(brief.hasSpokenDialogue, true);
  assert.ok(brief.dialogueLines.some((d) => d.text.includes('क्या यह ट्रेन समय पर आएगी?')));

  const assisted = await assistPromptWithDirector({
    prompt: 'Drone tracking Aarav walking down rainy neon steps',
    style: 'realistic-cinematic',
    dialogueLanguage: 'en-US',
  });
  assert.ok(assisted.enhancedPrompt.length > 10);
  assert.equal(assisted.suggestedCamera, 'drone-shot');
});

test('videoEditor applies natural edit filters & probeVideoDurationSeconds probes real MP4 output', async () => {
  const sourceBuf = await makeTestMp4(2);
  const editedBuf = await applyVideoToVideoStyle({
    sourceVideoBuffer: sourceBuf,
    style: 'realistic-cinematic',
    resolution: '480p',
    targetDurationSeconds: 2,
    editInstruction: 'Stabilize camera shake and shift lighting to warm golden hour sunset',
    cameraMovement: 'zoom-in',
  });
  assert.ok(editedBuf.length > 1000);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-test-'));
  const probeFile = path.join(dir, 'edited.mp4');
  try {
    fs.writeFileSync(probeFile, editedBuf);
    const probed = await probeVideoDurationSeconds(probeFile);
    assert.ok(probed >= 1.5 && probed <= 2.5, `Expected ~2s, got ${probed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('StudioStore tracks ETA, live stages, actual duration, processing time, and project rename', () => {
  const store = new StudioStore({ persistToDisk: false });
  store.upsertUserSession({
    uid: 'u_owner_exp',
    email: 'adhikarygamingyt@gmail.com',
    emailVerified: true,
    displayName: 'Abir Adhikary',
  });

  const eta = store.getGenerationEtaEstimate({
    modelId: 'ltx-video',
    mode: 'text-to-video',
    resolution: '720p',
    durationSeconds: 1250,
    qualityMode: 'high',
    hasAudio: true,
    hasLipSync: true,
  });
  assert.ok(eta.estimatedGenerationSeconds > 60);

  const enqueued = store.enqueueGeneration({
    userId: 'u_owner_exp',
    projectTitle: 'Mountain Intro',
    mode: 'text-to-video',
    workflowPreset: 'cinematic-film',
    prompt: 'A lone traveler crossing an emerald valley at sunrise.',
    style: 'realistic-cinematic',
    modelId: 'ltx-video',
    resolution: '720p',
    aspectRatio: '16:9',
    durationSeconds: 6,
    qualityMode: 'high',
    includeAudio: true,
  });

  assert.equal(enqueued.generation.projectTitle, 'Mountain Intro');
  assert.equal(enqueued.generation.generationStage, 'waiting_in_queue');
  assert.ok((enqueued.generation.estimatedGenerationSeconds ?? 0) > 0);

  const qItem = store.getUserDashboard('u_owner_exp').queue[0];
  store.markQueueProcessing(qItem.id);
  const afterStart = store.getGeneration(enqueued.generation.id)!;
  assert.equal(afterStart.generationStage, 'initializing');
  assert.ok(afterStart.processingStartedAt);

  const outPath = path.resolve(VIDEOS_DIR, `${enqueued.generation.id}.mp4`);
  fs.writeFileSync(outPath, Buffer.from('ftypmp42test'));
  try {
    store.completeGeneration(qItem.id, `/api/videos/${enqueued.generation.id}/stream`, {
      actualModelId: 'ltx-video',
      actualModelName: 'LTX-Video 0.9.5',
      actualProviderId: 'huggingface-spaces',
      actualDurationSeconds: 6.2,
    });
    const completed = store.getGeneration(enqueued.generation.id)!;
    assert.equal(completed.status, 'completed');
    assert.equal(completed.generationStage, 'completed');
    assert.equal(completed.actualDurationSeconds, 6.2);
    assert.ok(typeof completed.processingTimeSeconds === 'number');

    const renamed = store.renameGeneration(
      enqueued.generation.id,
      'u_owner_exp',
      true,
      'Alpine Valley Final Cut'
    );
    assert.equal(renamed.projectTitle, 'Alpine Valley Final Cut');
  } finally {
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
});
