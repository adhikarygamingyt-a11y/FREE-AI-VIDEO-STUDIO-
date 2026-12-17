import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { GoogleGenAI } from '@google/genai';
import type {
  AudioTrackRecord,
  DialogueLineSpec,
  PromptDirectorBrief,
  StudioLanguage,
  VoiceGender,
} from '../src/types/studio';

const execFileAsync = promisify(execFile);

export const AUDIO_DIR = path.resolve(process.cwd(), 'storage', 'audio');

// Dedicated module-scope v1beta client for Gemini 3.8 TTS & transcription
const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

export const VOICE_PRESETS: Record<VoiceGender, { name: string; label: string }[]> = {
  female: [
    { name: 'Kore', label: 'Kore — Clear Expressive Female' },
    { name: 'Zephyr', label: 'Zephyr — Soft Warm Female' },
  ],
  male: [
    { name: 'Charon', label: 'Charon — Deep Narrative Male' },
    { name: 'Fenrir', label: 'Fenrir — Energetic Bold Male' },
    { name: 'Puck', label: 'Puck — Friendly Conversational Male' },
  ],
};

export function pickDefaultVoice(gender: VoiceGender, requestedVoice?: string): string {
  const pool = VOICE_PRESETS[gender];
  if (requestedVoice && pool.some((v) => v.name === requestedVoice)) {
    return requestedVoice;
  }
  return pool[0].name;
}

export async function probeAudioDuration(filePath: string): Promise<number> {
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
    const val = Number.parseFloat(stdout.trim());
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(Math.min(999, ms)).padStart(3, '0')}`;
}

export function formatVttTimestamp(sec: number): string {
  return formatSrtTimestamp(sec).replace(',', '.');
}

export function generateTimedSubtitles(
  text: string,
  totalDurationSeconds: number
): { srt: string; vtt: string } {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { srt: '', vtt: 'WEBVTT\n\n' };
  }
  const safeTotal = Math.max(2, totalDurationSeconds);
  const rawChunks = cleaned
    .split(/(?<=[।.!?])\s+/)
    .flatMap((sentence) => {
      const words = sentence.split(/\s+/).filter(Boolean);
      const out: string[] = [];
      for (let i = 0; i < words.length; i += 8) {
        out.push(words.slice(i, i + 8).join(' '));
      }
      return out;
    })
    .filter(Boolean);

  const chunks = rawChunks.length > 0 ? rawChunks : [cleaned];
  const step = safeTotal / chunks.length;

  const srtLines: string[] = [];
  const vttLines: string[] = ['WEBVTT', ''];

  chunks.forEach((chunk, idx) => {
    const start = idx * step;
    const end = Math.min(safeTotal, (idx + 1) * step - 0.05);
    const safeEnd = Math.max(start + 0.4, end);

    srtLines.push(String(idx + 1));
    srtLines.push(`${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(safeEnd)}`);
    srtLines.push(chunk);
    srtLines.push('');

    vttLines.push(`${formatVttTimestamp(start)} --> ${formatVttTimestamp(safeEnd)}`);
    vttLines.push(chunk);
    vttLines.push('');
  });

  return {
    srt: srtLines.join('\n').trim(),
    vtt: vttLines.join('\n').trim(),
  };
}

function buildAtempoFilter(speed: number): string {
  const clamped = Math.max(0.6, Math.min(1.8, speed));
  return `atempo=${clamped.toFixed(2)}`;
}

/**
 * Generates real WAV speech audio via @google/genai `gemini-3.8-flash-lite-tts` (unary output already includes 44-byte RIFF WAV header).
 */
export async function synthesizeSpeechWav(params: {
  text: string;
  language: StudioLanguage;
  gender: VoiceGender;
  voiceName?: string;
  stylePrompt?: string;
  speed?: number;
}): Promise<{ wavBuffer: Buffer; durationSeconds: number; voiceUsed: string }> {
  if (!audioAi || !process.env.GEMINI_API_KEY) {
    throw new Error('Speech synthesis requires GEMINI_API_KEY configured on the server.');
  }
  const cleanText = params.text.trim();
  if (!cleanText) {
    throw new Error('Speech text cannot be empty.');
  }

  const voice = pickDefaultVoice(params.gender, params.voiceName);
  const langLabel =
    params.language === 'hi-IN'
      ? 'Natural fluent Hindi pronunciation'
      : params.language === 'bn-IN'
      ? 'Natural fluent Bengali pronunciation'
      : 'Natural fluent English pronunciation';
  const styleDesc = params.stylePrompt?.trim()
    ? `${params.stylePrompt.trim()}, ${langLabel}`
    : `Clear, expressive natural voice acting, ${langLabel}`;

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: cleanText,
        annotations: [
          {
            type: 'speech_metadata',
            style: styleDesc,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: params.language,
          voice,
        },
      ],
    },
    store: false,
  });

  const audioOut = interaction.output_audio;
  if (!audioOut?.data) {
    throw new Error('Gemini TTS did not return an audio waveform.');
  }

  let wavBuffer = Buffer.from(audioOut.data, 'base64');
  if (wavBuffer.length < 100) {
    throw new Error('Gemini TTS returned an unexpectedly small audio clip.');
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-wav-'));
  try {
    const rawPath = path.join(workDir, 'raw.wav');
    fs.writeFileSync(rawPath, wavBuffer);

    const speed = params.speed ?? 1;
    if (Math.abs(speed - 1) >= 0.04) {
      const pacedPath = path.join(workDir, 'paced.wav');
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', rawPath, '-af', buildAtempoFilter(speed), '-ar', '24000', '-ac', '1', pacedPath],
        { timeout: 25_000 }
      );
      wavBuffer = fs.readFileSync(pacedPath);
    }

    const finalPath = path.join(workDir, 'measure.wav');
    fs.writeFileSync(finalPath, wavBuffer);
    const dur = await probeAudioDuration(finalPath);
    return {
      wavBuffer,
      durationSeconds: dur > 0 ? dur : Math.max(1.5, cleanText.split(/\s+/).length * 0.45),
      voiceUsed: voice,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * Generates real multi-line dialogue WAV track (e.g. Hindi/Bengali/English male & female conversation)
 * normalized & concatenated cleanly via FFmpeg.
 */
export async function synthesizeDialogueTrackWav(
  lines: DialogueLineSpec[],
  fallbackLanguage: StudioLanguage = 'en-US',
  fallbackGender: VoiceGender = 'female'
): Promise<{ wavBuffer: Buffer; durationSeconds: number; combinedText: string; voiceSummary: string }> {
  if (lines.length === 0) {
    throw new Error('No dialogue lines provided for synthesis.');
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dialogue-mix-'));
  try {
    const partPaths: string[] = [];
    const voicesUsed = new Set<string>();
    const combinedText = lines.map((l) => l.text).join(' ');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lang = line.language || fallbackLanguage;
      const gender = line.gender || fallbackGender;
      const { wavBuffer, voiceUsed } = await synthesizeSpeechWav({
        text: line.text,
        language: lang,
        gender,
        stylePrompt: line.emotion ? `${line.emotion} speaking style` : undefined,
      });
      voicesUsed.add(`${line.speaker} (${voiceUsed})`);

      const rawPart = path.join(workDir, `part_${i}.wav`);
      const normPart = path.join(workDir, `norm_${i}.wav`);
      fs.writeFileSync(rawPart, wavBuffer);
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', rawPart, '-ar', '24000', '-ac', '2', '-c:a', 'pcm_s16le', normPart],
        { timeout: 25_000 }
      );
      partPaths.push(normPart);
    }

    if (partPaths.length === 1) {
      const buf = fs.readFileSync(partPaths[0]);
      const dur = await probeAudioDuration(partPaths[0]);
      return {
        wavBuffer: buf,
        durationSeconds: Math.max(1, dur),
        combinedText,
        voiceSummary: Array.from(voicesUsed).join(', '),
      };
    }

    const concatList = path.join(workDir, 'list.txt');
    const outPath = path.join(workDir, 'dialogue.wav');
    fs.writeFileSync(
      concatList,
      partPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
      'utf8'
    );
    await execFileAsync(
      'ffmpeg',
      ['-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', outPath],
      { timeout: 30_000 }
    );
    const outBuf = fs.readFileSync(outPath);
    const dur = await probeAudioDuration(outPath);
    return {
      wavBuffer: outBuf,
      durationSeconds: Math.max(1, dur),
      combinedText,
      voiceSummary: Array.from(voicesUsed).join(', '),
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * Real server-side FFmpeg procedural Background Music & Sound Effects synthesis (100% free, zero paid keys).
 */
export async function synthesizeProceduralAudioBedWav(
  mood: PromptDirectorBrief['bgmMood'] | string,
  durationSeconds: number
): Promise<Buffer> {
  const safeDur = Math.max(2, Math.min(1250, Math.round(durationSeconds)));
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bgm-sfx-'));
  const outPath = path.join(workDir, 'bed.wav');

  try {
    let lavfiExpr =
      'sine=f=220:sample_rate=24000,sine=f=277.18:sample_rate=24000,amix=inputs=2:duration=shortest,lowpass=f=750,volume=0.14';

    switch (mood) {
      case 'train-rails':
        lavfiExpr =
          'anoisesrc=color=brown:r=24000:a=0.22,lowpass=f=320,tremolo=f=2.8:d=0.65';
        break;
      case 'horror-suspense':
        lavfiExpr =
          'aevalsrc=0.12*sin(2*PI*55*t)+0.08*sin(2*PI*58.5*t)+0.04*sin(2*PI*110*t):s=24000,lowpass=f=500';
        break;
      case 'action-pulse':
        lavfiExpr =
          'aevalsrc=0.14*sin(2*PI*73.42*t)*(0.5+0.5*sin(2*PI*2.5*t))+0.09*sin(2*PI*146.83*t):s=24000,lowpass=f=900';
        break;
      case 'comedy-light':
        lavfiExpr =
          'aevalsrc=0.11*sin(2*PI*392*t)*(0.5+0.5*sin(2*PI*3*t))+0.08*sin(2*PI*493.88*t):s=24000,lowpass=f=1200';
        break;
      case 'romantic-warm':
        lavfiExpr =
          'aevalsrc=0.10*sin(2*PI*261.63*t)+0.08*sin(2*PI*329.63*t)+0.06*sin(2*PI*392*t):s=24000,lowpass=f=850';
        break;
      case 'nature-wind':
        lavfiExpr =
          'anoisesrc=color=pink:r=24000:a=0.16,bandpass=f=420:width_type=h:w=300,tremolo=f=0.4:d=0.45';
        break;
      case 'educational-calm':
        lavfiExpr =
          'aevalsrc=0.09*sin(2*PI*220*t)+0.07*sin(2*PI*329.63*t)+0.05*sin(2*PI*440*t):s=24000,lowpass=f=800';
        break;
      case 'cinema-drama':
      default:
        lavfiExpr =
          'aevalsrc=0.11*sin(2*PI*110*t)+0.08*sin(2*PI*164.81*t)+0.06*sin(2*PI*220*t):s=24000,lowpass=f=700';
        break;
    }

    const fadeOutStart = Math.max(0.2, safeDur - 0.8).toFixed(2);
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        lavfiExpr,
        '-t',
        String(safeDur),
        '-af',
        `afade=t=in:st=0:d=0.5,afade=t=out:st=${fadeOutStart}:d=0.7`,
        '-ar',
        '24000',
        '-ac',
        '2',
        outPath,
      ],
      { timeout: 30_000 }
    );
    return fs.readFileSync(outPath);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

/**
 * Muxes video + voiceover audio (+ balanced background bed) into a clean H.264/AAC MP4.
 * Loops or pads audio cleanly so duration matches the video stream without cutting frames.
 */
export async function muxAudioIntoVideoMp4(params: {
  videoBuffer: Buffer;
  voiceWav?: Buffer;
  bgmWav?: Buffer;
  targetDurationSeconds: number;
  voiceVolume?: number;
  bgmVolume?: number;
}): Promise<Buffer> {
  if (!params.voiceWav && !params.bgmWav) {
    return params.videoBuffer;
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vid-mux-'));
  try {
    const vidPath = path.join(workDir, 'in.mp4');
    const outPath = path.join(workDir, 'out.mp4');
    fs.writeFileSync(vidPath, params.videoBuffer);

    const safeDur = Math.max(1, Math.round(params.targetDurationSeconds));
    const vVol = params.voiceVolume ?? 1.0;
    const bVol = params.bgmVolume ?? 0.22;

    if (params.voiceWav && params.bgmWav) {
      const voicePath = path.join(workDir, 'voice.wav');
      const bgmPath = path.join(workDir, 'bgm.wav');
      fs.writeFileSync(voicePath, params.voiceWav);
      fs.writeFileSync(bgmPath, params.bgmWav);

      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          vidPath,
          '-i',
          voicePath,
          '-stream_loop',
          '-1',
          '-i',
          bgmPath,
          '-filter_complex',
          `[1:a]aresample=24000,apad,volume=${vVol.toFixed(2)}[va];[2:a]aresample=24000,volume=${bVol.toFixed(2)}[ba];[va][ba]amix=inputs=2:duration=first:dropout_transition=2,atrim=0:${safeDur}[aout]`,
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
          '-shortest',
          '-movflags',
          '+faststart',
          outPath,
        ],
        { timeout: 60_000 }
      );
    } else if (params.voiceWav) {
      const voicePath = path.join(workDir, 'voice.wav');
      fs.writeFileSync(voicePath, params.voiceWav);

      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          vidPath,
          '-i',
          voicePath,
          '-filter_complex',
          `[1:a]aresample=24000,apad,volume=${vVol.toFixed(2)},atrim=0:${safeDur}[aout]`,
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
          outPath,
        ],
        { timeout: 60_000 }
      );
    } else if (params.bgmWav) {
      const bgmPath = path.join(workDir, 'bgm.wav');
      fs.writeFileSync(bgmPath, params.bgmWav);

      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          vidPath,
          '-stream_loop',
          '-1',
          '-i',
          bgmPath,
          '-filter_complex',
          `[1:a]aresample=24000,volume=${bVol.toFixed(2)},atrim=0:${safeDur}[aout]`,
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
          '-shortest',
          '-movflags',
          '+faststart',
          outPath,
        ],
        { timeout: 60_000 }
      );
    }

    const buf = fs.readFileSync(outPath);
    return buf.length >= 1024 ? buf : params.videoBuffer;
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

export function saveAudioAssetToDisk(userId: string, params: {
  kind: AudioTrackRecord['kind'];
  title: string;
  text?: string;
  language: StudioLanguage;
  gender: VoiceGender;
  voiceName: string;
  stylePrompt?: string;
  durationSeconds: number;
  wavBuffer: Buffer;
  includeSubtitles?: boolean;
}): AudioTrackRecord {
  if (!fs.existsSync(AUDIO_DIR)) {
    fs.mkdirSync(AUDIO_DIR, { recursive: true });
  }
  const id = `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const target = path.resolve(AUDIO_DIR, `${id}.wav`);
  if (!target.startsWith(AUDIO_DIR + path.sep)) {
    throw new Error('Invalid audio storage path.');
  }
  fs.writeFileSync(target, params.wavBuffer);

  const subs =
    params.includeSubtitles !== false && params.text
      ? generateTimedSubtitles(params.text, params.durationSeconds)
      : { srt: undefined, vtt: undefined };

  return {
    id,
    userId,
    kind: params.kind,
    title: params.title.slice(0, 120),
    text: params.text?.slice(0, 2000),
    language: params.language,
    gender: params.gender,
    voiceName: params.voiceName,
    stylePrompt: params.stylePrompt,
    durationSeconds: Number(params.durationSeconds.toFixed(2)),
    audioUrl: `/api/audio/${id}/stream`,
    subtitleSrt: subs.srt,
    subtitleVtt: subs.vtt,
    createdAt: new Date().toISOString(),
  };
}
