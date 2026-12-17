import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { promisify } from 'util';
import {
  extractLastFrame,
  probeVideoDuration,
  stitchClipsToTargetDuration,
} from './videoStitcher';

const execFileAsync = promisify(execFile);

async function makeSyntheticClip(color: string, durationSec: number): Promise<Buffer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vidtestclip-'));
  const out = path.join(dir, 'clip.mp4');
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=${color}:s=320x180:r=24:d=${durationSec}`,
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

async function measureBufferDuration(buf: Buffer): Promise<number> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vidprobe-'));
  const out = path.join(dir, 'out.mp4');
  try {
    fs.writeFileSync(out, buf);
    return await probeVideoDuration(out);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('extractLastFrame extracts a valid JPEG frame from an MP4 clip', async () => {
  const clip = await makeSyntheticClip('navy', 2);
  const frame = await extractLastFrame(clip);
  assert.ok(frame && frame.length >= 256);
});

test('stitchClipsToTargetDuration assembles 12s and 50s continuous playable MP4s', async () => {
  const clipA = await makeSyntheticClip('darkred', 2);
  const clipB = await makeSyntheticClip('darkgreen', 2);

  const mp4_12 = await stitchClipsToTargetDuration([clipA], 12);
  const dur12 = await measureBufferDuration(mp4_12);
  assert.ok(dur12 >= 11.5 && dur12 <= 12.6, `Expected ~12s, got ${dur12}`);

  const mp4_50 = await stitchClipsToTargetDuration([clipA, clipB], 50);
  const dur50 = await measureBufferDuration(mp4_50);
  assert.ok(dur50 >= 49.0 && dur50 <= 50.6, `Expected ~50s, got ${dur50}`);
});

test('stitchClipsToTargetDuration supports full 20m 50s (1250s) platform ceiling', async () => {
  const clip = await makeSyntheticClip('steelblue', 3);
  const mp4_1250 = await stitchClipsToTargetDuration([clip], 1250);
  const dur1250 = await measureBufferDuration(mp4_1250);
  assert.ok(dur1250 >= 1245 && dur1250 <= 1252, `Expected ~1250s (20m 50s), got ${dur1250}`);
});
