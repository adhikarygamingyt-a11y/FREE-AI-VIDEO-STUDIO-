import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type {
  CameraMovementId,
  CinematicStyleId,
  VideoEditorExportRequest,
  VideoResolution,
} from '../src/types/studio';
import { clampDurationSeconds } from '../src/utils/studioLogic';
import { probeVideoDuration } from './videoStitcher';

const execFileAsync = promisify(execFile);

export function resolveResolutionDims(res: VideoResolution): { width: number; height: number } {
  switch (res) {
    case '1080p':
      return { width: 1920, height: 1080 };
    case '480p':
      return { width: 854, height: 480 };
    case '720p':
    default:
      return { width: 1280, height: 720 };
  }
}

function resolveStyleColorFilter(style: CinematicStyleId): string {
  switch (style) {
    case 'anime':
    case 'cartoon':
      return 'eq=saturation=1.35:contrast=1.12,unsharp=5:5:0.8:5:5:0.0';
    case 'horror':
      return 'eq=saturation=0.58:contrast=1.22:brightness=-0.06,colorbalance=bs=0.14:gs=-0.04';
    case 'romance':
      return 'eq=saturation=1.15:contrast=1.05:brightness=0.03,colorbalance=rs=0.12:gs=0.03:bs=-0.08';
    case 'action':
      return 'eq=contrast=1.18:saturation=1.12,unsharp=5:5:0.7';
    case '3d-animation':
    case 'anatomy-3d':
    case 'educational-animation':
    case 'pregnancy-fetal':
      return 'eq=contrast=1.08:saturation=1.1,hqdn3d=1.5:1.5:6:6';
    case 'historical-cinematic':
      return 'eq=saturation=0.82:contrast=1.1,colorbalance=rs=0.08:bs=-0.08';
    default:
      return 'eq=contrast=1.08:saturation=1.08:gamma=1.02';
  }
}

function buildNaturalEditFilters(
  editInstruction: string | undefined,
  cameraMovement: CameraMovementId | undefined,
  dims: { width: number; height: number }
): { extraFilters: string[]; outpaintComplex: boolean } {
  const lower = (editInstruction ?? '').toLowerCase();
  const extraFilters: string[] = [];
  let outpaintComplex = false;

  if (/\b(stabiliz|deshake|steady|smooth shaky)\b/.test(lower)) {
    extraFilters.push('deshake=rx=16:ry=16:edge=mirror');
  }
  if (/\b(golden hour|sunset|warm light|sunrise)\b/.test(lower)) {
    extraFilters.push('colorbalance=rs=0.16:gs=0.06:bs=-0.12,eq=saturation=1.18:brightness=0.02');
  } else if (/\b(night|moonlight|dark|noir)\b/.test(lower)) {
    extraFilters.push('colorbalance=rs=-0.08:gs=-0.02:bs=0.18,eq=brightness=-0.09:contrast=1.24:saturation=0.72');
  } else if (/\b(rain|weather|storm|mist|fog|cool)\b/.test(lower)) {
    extraFilters.push('colorbalance=rs=-0.06:bs=0.14,eq=contrast=1.12:saturation=0.84,noise=alls=6:allf=t');
  }
  if (/\b(upscale|crisp|sharpen|hd|4k|enhance quality)\b/.test(lower)) {
    extraFilters.push('unsharp=5:5:0.95:5:5:0.25');
  }
  if (/\b(outpaint|expand frame|cinema frame|widescreen expand)\b/.test(lower)) {
    outpaintComplex = true;
  }

  // Subtle stabilized camera motion when explicitly requested
  if (cameraMovement === 'zoom-in' || cameraMovement === 'dolly-in') {
    extraFilters.push(
      `crop=iw*0.88:ih*0.88:(iw-ow)/2:(ih-oh)/2,scale=${dims.width}:${dims.height}:flags=lanczos`
    );
  } else if (cameraMovement === 'pan-left') {
    extraFilters.push(
      `crop=iw*0.9:ih*0.9:max(0\\,(iw-ow)*(1-min(1\\,t/8))):((ih-oh)/2),scale=${dims.width}:${dims.height}:flags=lanczos`
    );
  } else if (cameraMovement === 'pan-right') {
    extraFilters.push(
      `crop=iw*0.9:ih*0.9:min(iw-ow\\,(iw-ow)*min(1\\,t/8)):((ih-oh)/2),scale=${dims.width}:${dims.height}:flags=lanczos`
    );
  } else if (cameraMovement === 'tilt-up') {
    extraFilters.push(
      `crop=iw*0.9:ih*0.9:((iw-ow)/2):max(0\\,(ih-oh)*(1-min(1\\,t/8))),scale=${dims.width}:${dims.height}:flags=lanczos`
    );
  } else if (cameraMovement === 'tilt-down') {
    extraFilters.push(
      `crop=iw*0.9:ih*0.9:((iw-ow)/2):min(ih-oh\\,(ih-oh)*min(1\\,t/8)),scale=${dims.width}:${dims.height}:flags=lanczos`
    );
  }

  return { extraFilters, outpaintComplex };
}

/**
 * Video-to-Video & AI Video Editing transformation pipeline: applies cinematic grading, natural-language
 * edit directives (stabilization, relighting, weather, outpainting, sharpening), camera motion,
 * and target resolution rendering via FFmpeg while preserving uploaded motion continuity.
 */
export async function applyVideoToVideoStyle(params: {
  sourceVideoBuffer: Buffer;
  style: CinematicStyleId;
  resolution: VideoResolution;
  targetDurationSeconds: number;
  editInstruction?: string;
  cameraMovement?: CameraMovementId;
  seed?: number;
}): Promise<Buffer> {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vid-v2v-'));
  try {
    const inPath = path.join(workDir, 'source.mp4');
    const outPath = path.join(workDir, 'styled.mp4');
    fs.writeFileSync(inPath, params.sourceVideoBuffer);

    const dims = resolveResolutionDims(params.resolution);
    const colorFilter = resolveStyleColorFilter(params.style);
    const safeDur = clampDurationSeconds(params.targetDurationSeconds);
    const srcDur = await probeVideoDuration(inPath);
    const loopCount = srcDur > 0 && safeDur > srcDur ? Math.ceil(safeDur / srcDur) : 0;

    const { extraFilters, outpaintComplex } = buildNaturalEditFilters(
      params.editInstruction,
      params.cameraMovement,
      dims
    );

    const postFilterParts = [colorFilter, ...extraFilters, 'format=yuv420p'].filter(Boolean);
    const vf = `scale=${dims.width}:${dims.height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${dims.width}:${dims.height}:(ow-iw)/2:(oh-ih)/2,fps=24,${postFilterParts.join(',')}`;

    const filterComplexOutpaint = `[0:v]scale=${dims.width}:${dims.height}:force_original_aspect_ratio=increase,crop=${dims.width}:${dims.height},gblur=sigma=24[bg];[0:v]scale=${dims.width}:${dims.height}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,fps=24,${postFilterParts.join(',')}[vout]`;

    const buildArgs = (includeAudio: boolean): string[] => {
      const base = [
        '-y',
        ...(loopCount > 0 ? ['-stream_loop', String(loopCount)] : []),
        '-i',
        inPath,
        '-t',
        String(safeDur),
      ];
      if (outpaintComplex) {
        base.push('-filter_complex', filterComplexOutpaint, '-map', '[vout]');
        if (includeAudio) base.push('-map', '0:a?');
      } else {
        base.push('-vf', vf);
      }
      base.push(
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '21',
        ...(includeAudio ? ['-c:a', 'aac', '-b:a', '128k'] : ['-an']),
        '-movflags',
        '+faststart',
        outPath
      );
      return base;
    };

    try {
      await execFileAsync('ffmpeg', buildArgs(true), { timeout: 120_000 });
    } catch {
      await execFileAsync('ffmpeg', buildArgs(false), { timeout: 120_000 });
    }

    const out = fs.readFileSync(outPath);
    if (out.length < 1024) {
      throw new Error('Video-to-Video export produced an empty MP4 file.');
    }
    return out;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

function buildAtempoChain(speed: number): string {
  const s = Math.max(0.5, Math.min(2.0, speed));
  return `atempo=${s.toFixed(2)}`;
}

async function hasAudioStream(filePath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'a',
      '-show_entries',
      'stream=index',
      '-of',
      'csv=p=0',
      filePath,
    ]);
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * Full multi-clip FFmpeg timeline exporter for the built-in Video Editor:
 * supports trim, speed, transitions (`fade`, `wipeleft`, `dissolve`, `slideleft`),
 * text/subtitle overlays (safely written to temp textfile), voice + BGM mixing, and 480p/720p/1080p export.
 */
export async function exportEditedVideoMp4(params: {
  request: VideoEditorExportRequest;
  clipBuffers: { buffer: Buffer; trimStartSec?: number; trimEndSec?: number; speed?: number }[];
  voiceWav?: Buffer;
  bgmWav?: Buffer;
}): Promise<{ mp4Buffer: Buffer; durationSeconds: number }> {
  if (params.clipBuffers.length === 0) {
    throw new Error('Add at least one video clip to export.');
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vid-edit-'));
  try {
    const resolution: VideoResolution = params.request.resolution ?? '720p';
    const dims = resolveResolutionDims(resolution);

    // 1) Normalize, trim, and retime each timeline clip
    const normPaths: string[] = [];
    const normDurs: number[] = [];

    for (let i = 0; i < params.clipBuffers.length; i++) {
      const clip = params.clipBuffers[i];
      const rawPath = path.join(workDir, `raw_${i}.mp4`);
      const normPath = path.join(workDir, `norm_${i}.mp4`);
      fs.writeFileSync(rawPath, clip.buffer);

      const srcHasAudio = await hasAudioStream(rawPath);
      const speed = Math.max(0.5, Math.min(2.0, clip.speed ?? 1));
      const trimStart = Math.max(0, clip.trimStartSec ?? 0);
      const trimEnd = clip.trimEndSec && clip.trimEndSec > trimStart ? clip.trimEndSec : undefined;

      const args: string[] = ['-y'];
      if (trimStart > 0) args.push('-ss', trimStart.toFixed(2));
      if (trimEnd !== undefined) args.push('-to', trimEnd.toFixed(2));
      args.push('-i', rawPath);
      if (!srcHasAudio) {
        args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=24000');
      }

      const vPts = Math.abs(speed - 1) >= 0.03 ? `,setpts=PTS/${speed.toFixed(2)}` : '';
      const vf = `scale=${dims.width}:${dims.height}:force_original_aspect_ratio=decrease,pad=${dims.width}:${dims.height}:(ow-iw)/2:(oh-ih)/2,fps=24${vPts},format=yuv420p`;

      args.push('-vf', vf);
      if (srcHasAudio && Math.abs(speed - 1) >= 0.03) {
        args.push('-af', buildAtempoChain(speed));
      }
      args.push(
        '-map',
        '0:v:0',
        '-map',
        srcHasAudio ? '0:a:0' : '1:a:0',
        ...(srcHasAudio ? [] : ['-shortest']),
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '22',
        '-c:a',
        'aac',
        '-ar',
        '24000',
        '-ac',
        '2',
        normPath
      );

      await execFileAsync('ffmpeg', args, { timeout: 90_000 });
      const d = await probeVideoDuration(normPath);
      if (d > 0) {
        normPaths.push(normPath);
        normDurs.push(d);
      }
    }

    if (normPaths.length === 0) {
      throw new Error('Could not decode any timeline clips for export.');
    }

    // 2) Concatenate or apply xfade transitions
    let masterVideoPath = normPaths[0];
    const transition = params.request.transition ?? 'fade';
    const transDur = Math.max(0.25, Math.min(1.5, params.request.transitionDuration ?? 0.5));

    if (normPaths.length > 1) {
      const mergedPath = path.join(workDir, 'merged.mp4');
      if (transition !== 'none' && normDurs.every((d) => d > transDur + 0.3)) {
        try {
          const args: string[] = ['-y'];
          for (const p of normPaths) args.push('-i', p);

          let filter = '';
          let offset = normDurs[0] - transDur;
          for (let k = 1; k < normPaths.length; k++) {
            const vLeft = k === 1 ? '[0:v]' : `[vx${k - 1}]`;
            const vOut = k === normPaths.length - 1 ? '[vout]' : `[vx${k}]`;
            filter += `${vLeft}[${k}:v]xfade=transition=${transition}:duration=${transDur.toFixed(2)}:offset=${Math.max(0.1, offset).toFixed(3)}${vOut};`;

            const aLeft = k === 1 ? '[0:a]' : `[ax${k - 1}]`;
            const aOut = k === normPaths.length - 1 ? '[aout]' : `[ax${k}]`;
            filter += `${aLeft}[${k}:a]acrossfade=d=${transDur.toFixed(2)}${aOut};`;

            offset += normDurs[k] - transDur;
          }

          args.push(
            '-filter_complex',
            filter.replace(/;$/, ''),
            '-map',
            '[vout]',
            '-map',
            '[aout]',
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            '22',
            '-c:a',
            'aac',
            '-ar',
            '24000',
            '-ac',
            '2',
            mergedPath
          );
          await execFileAsync('ffmpeg', args, { timeout: 120_000 });
          masterVideoPath = mergedPath;
        } catch {
          // Fallback cleanly to concat demuxer
        }
      }

      if (masterVideoPath !== mergedPath) {
        const listTxt = path.join(workDir, 'concat.txt');
        fs.writeFileSync(
          listTxt,
          normPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
          'utf8'
        );
        await execFileAsync(
          'ffmpeg',
          ['-y', '-f', 'concat', '-safe', '0', '-i', listTxt, '-c', 'copy', mergedPath],
          { timeout: 90_000 }
        );
        masterVideoPath = mergedPath;
      }
    }

    // 3) Apply optional title/subtitle text overlay safely via temp textfile
    let visualReadyPath = masterVideoPath;
    const overlayCaption = (params.request.overlayText || params.request.subtitleText || '').trim().slice(0, 120);
    if (overlayCaption.length > 0) {
      const txtPath = path.join(workDir, 'caption.txt');
      fs.writeFileSync(txtPath, overlayCaption, 'utf8');
      const overlaidPath = path.join(workDir, 'overlaid.mp4');
      try {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            masterVideoPath,
            '-vf',
            `drawtext=textfile='${txtPath.replace(/'/g, "'\\''")}':fontcolor=white:fontsize=28:box=1:boxcolor=black@0.55:boxborderw=10:x=(w-text_w)/2:y=h-th-36`,
            '-c:v',
            'libx264',
            '-preset',
            'ultrafast',
            '-crf',
            '22',
            '-c:a',
            'copy',
            overlaidPath,
          ],
          { timeout: 90_000 }
        );
        visualReadyPath = overlaidPath;
      } catch {
        // Fallback if fontconfig/drawtext unavailable in minimal container
        visualReadyPath = masterVideoPath;
      }
    }

    // 4) Mix optional voiceover WAV and/or BGM WAV with existing audio track
    let finalPath = visualReadyPath;
    if (params.voiceWav || params.bgmWav) {
      const mixedPath = path.join(workDir, 'final_mix.mp4');
      const args: string[] = ['-y', '-i', visualReadyPath];
      const audioInputs: string[] = ['[0:a]aresample=24000,volume=0.85[a0]'];
      const labels: string[] = ['[a0]'];
      let nextIdx = 1;

      if (params.voiceWav) {
        const vp = path.join(workDir, 'voice.wav');
        fs.writeFileSync(vp, params.voiceWav);
        args.push('-i', vp);
        const vVol = Math.max(0, Math.min(2, params.request.voiceVolume ?? 1.0));
        audioInputs.push(`[${nextIdx}:a]aresample=24000,apad,volume=${vVol.toFixed(2)}[av]`);
        labels.push('[av]');
        nextIdx += 1;
      }
      if (params.bgmWav) {
        const bp = path.join(workDir, 'bgm.wav');
        fs.writeFileSync(bp, params.bgmWav);
        args.push('-stream_loop', '-1', '-i', bp);
        const bVol = Math.max(0, Math.min(1.5, params.request.bgmVolume ?? 0.25));
        audioInputs.push(`[${nextIdx}:a]aresample=24000,volume=${bVol.toFixed(2)}[ab]`);
        labels.push('[ab]');
      }

      const masterDur = Math.max(1, await probeVideoDuration(visualReadyPath));
      const filterComplex = `${audioInputs.join(';')};${labels.join('')}amix=inputs=${labels.length}:duration=first:dropout_transition=2,atrim=0:${masterDur.toFixed(2)}[aout]`;

      args.push(
        '-filter_complex',
        filterComplex,
        '-map',
        '0:v:0',
        '-map',
        '[aout]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        mixedPath
      );
      await execFileAsync('ffmpeg', args, { timeout: 90_000 });
      finalPath = mixedPath;
    }

    const outBuf = fs.readFileSync(finalPath);
    const outDur = await probeVideoDuration(finalPath);
    return {
      mp4Buffer: outBuf,
      durationSeconds: Number((outDur > 0 ? outDur : 4).toFixed(2)),
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

export function createExportVideoId(): string {
  return `edit_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
}
