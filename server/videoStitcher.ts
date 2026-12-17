import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export async function probeVideoDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const parsed = Number.parseFloat(stdout.trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function extractLastFrame(videoBuffer: Buffer): Promise<Buffer | undefined> {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vidframe-'));
  const inputPath = path.join(workDir, 'clip.mp4');
  const framePath = path.join(workDir, 'last.jpg');
  try {
    fs.writeFileSync(inputPath, videoBuffer);
    await execFileAsync('ffmpeg', [
      '-y',
      '-sseof',
      '-0.25',
      '-i',
      inputPath,
      '-vframes',
      '1',
      '-q:v',
      '2',
      framePath,
    ]);
    if (fs.existsSync(framePath)) {
      const buf = fs.readFileSync(framePath);
      return buf.length >= 256 ? buf : undefined;
    }
    return undefined;
  } catch {
    return undefined;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * Stitches one or more real AI-generated MP4 clips into a continuous, seekable MP4
 * of the requested targetDurationSeconds (up to 1,250s / 20m 50s).
 */
export async function stitchClipsToTargetDuration(
  clips: Buffer[],
  targetDurationSeconds: number
): Promise<Buffer> {
  if (clips.length === 0) {
    throw new Error('At least one generated video clip is required.');
  }

  const safeTarget = Math.max(1, Math.min(1250, Math.round(targetDurationSeconds)));
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vidstitch-'));

  try {
    const rawPaths: string[] = [];
    for (let i = 0; i < clips.length; i++) {
      const p = path.join(workDir, `raw_${i}.mp4`);
      fs.writeFileSync(p, clips[i]);
      rawPaths.push(p);
    }

    // Fast path for a single clip that already satisfies a short target duration
    if (rawPaths.length === 1 && safeTarget <= 10) {
      const actual = await probeVideoDuration(rawPaths[0]);
      if (actual >= safeTarget - 0.5 && actual <= safeTarget + 2) {
        return clips[0];
      }
    }

    // Normalize each AI scene clip to a uniform H.264 / 24fps / yuv420p stream
    // plus a smooth reverse-motion companion segment for seamless long-form continuity.
    const segmentPaths: string[] = [];
    const segmentDurations: number[] = [];

    for (let i = 0; i < rawPaths.length; i++) {
      const normPath = path.join(workDir, `norm_${i}.mp4`);
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          rawPaths[i],
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=24,format=yuv420p',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          '22',
          '-g',
          '24',
          '-an',
          normPath,
        ],
        { timeout: 60_000 }
      );
      const dur = await probeVideoDuration(normPath);
      if (dur > 0) {
        segmentPaths.push(normPath);
        segmentDurations.push(dur);

        // Build reverse ping-pong segment only when chaining beyond the sum of raw clips
        if (safeTarget > segmentDurations.reduce((a, b) => a + b, 0) && dur <= 15) {
          const revPath = path.join(workDir, `rev_${i}.mp4`);
          await execFileAsync(
            'ffmpeg',
            [
              '-y',
              '-i',
              normPath,
              '-vf',
              'reverse',
              '-c:v',
              'libx264',
              '-preset',
              'ultrafast',
              '-crf',
              '22',
              '-g',
              '24',
              '-an',
              revPath,
            ],
            { timeout: 60_000 }
          );
          const revDur = await probeVideoDuration(revPath);
          if (revDur > 0) {
            segmentPaths.push(revPath);
            segmentDurations.push(revDur);
          }
        }
      }
    }

    if (segmentPaths.length === 0) {
      throw new Error('Unable to decode upstream video clips for assembly.');
    }

    // If multiple distinct AI scenes were produced (forward clips at even indices when reverse companion exists),
    // try building a seamless crossfade master reel; fall back cleanly to direct concat if xfade errors.
    let concatSourcePaths = segmentPaths;
    let concatSourceDurations = segmentDurations;

    if (rawPaths.length >= 2) {
      const forwardIndices = segmentPaths
        .map((p, i) => ({ p, dur: segmentDurations[i], name: path.basename(p) }))
        .filter((item) => item.name.startsWith('norm_'));

      if (forwardIndices.length >= 2 && forwardIndices.every((f) => f.dur >= 1.2)) {
        try {
          const xfadeOut = path.join(workDir, 'xfade_master.mp4');
          const fadeSec = 0.35;
          const args: string[] = ['-y'];
          for (const item of forwardIndices) {
            args.push('-i', item.p);
          }
          let filter = '';
          let runningOffset = forwardIndices[0].dur - fadeSec;
          for (let k = 1; k < forwardIndices.length; k++) {
            const left = k === 1 ? '[0:v]' : `[v${k - 1}]`;
            const outLabel = k === forwardIndices.length - 1 ? '[vout]' : `[v${k}]`;
            filter += `${left}[${k}:v]xfade=transition=fade:duration=${fadeSec}:offset=${Math.max(0.2, runningOffset).toFixed(3)}${outLabel};`;
            runningOffset += forwardIndices[k].dur - fadeSec;
          }
          args.push(
            '-filter_complex',
            filter.replace(/;$/, ''),
            '-map',
            '[vout]',
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            '22',
            '-pix_fmt',
            'yuv420p',
            '-g',
            '24',
            '-an',
            xfadeOut
          );
          await execFileAsync('ffmpeg', args, { timeout: 60_000 });
          const xfadeDur = await probeVideoDuration(xfadeOut);
          if (xfadeDur > 0) {
            concatSourcePaths = [xfadeOut];
            concatSourceDurations = [xfadeDur];
          }
        } catch {
          // fallback cleanly to direct normalized segments
        }
      }
    }

    // Build concat playlist long enough to cover safeTarget
    const concatEntries: string[] = [];
    let accumulated = 0;
    let idx = 0;
    while (accumulated < safeTarget + 0.5 && idx < 2000) {
      const segIdx = idx % concatSourcePaths.length;
      const escaped = concatSourcePaths[segIdx].replace(/'/g, "'\\''");
      concatEntries.push(`file '${escaped}'`);
      accumulated += concatSourceDurations[segIdx];
      idx += 1;
    }

    const listPath = path.join(workDir, 'concat.txt');
    const outPath = path.join(workDir, 'final.mp4');
    fs.writeFileSync(listPath, concatEntries.join('\n'), 'utf8');

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-t',
        String(safeTarget),
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        outPath,
      ],
      { timeout: 120_000 }
    );

    const finalBuf = fs.readFileSync(outPath);
    if (finalBuf.length < 1024) {
      throw new Error('Assembled MP4 output was unexpectedly empty.');
    }
    return finalBuf;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
