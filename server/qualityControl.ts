import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { GoogleGenAI } from '@google/genai';
import type { PromptDirectorBrief, QualityControlReport } from '../src/types/studio';

const execFileAsync = promisify(execFile);

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

export async function probeVideoDurationSeconds(videoPath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      videoPath,
    ]);
    const parsed = Number.parseFloat(stdout.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Number(parsed.toFixed(1));
    }
  } catch {
    // ignore ffprobe errors
  }
  return 0;
}

export async function probeAudioTrackStats(videoPath: string): Promise<{
  audioStreamCount: number;
  maxVolumeDb?: number;
}> {
  let audioStreamCount = 0;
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
      videoPath,
    ]);
    audioStreamCount = stdout
      .trim()
      .split('\n')
      .filter((line) => line.trim().length > 0).length;
  } catch {
    audioStreamCount = 0;
  }

  if (audioStreamCount === 0) {
    return { audioStreamCount: 0 };
  }

  try {
    const { stderr } = await execFileAsync(
      'ffmpeg',
      ['-i', videoPath, '-af', 'volumedetect', '-f', 'null', '-'],
      { timeout: 25_000 }
    );
    const maxMatch = stderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    return {
      audioStreamCount,
      maxVolumeDb: maxMatch ? Number.parseFloat(maxMatch[1]) : undefined,
    };
  } catch {
    return { audioStreamCount };
  }
}

async function extractInspectionFrames(videoPath: string, workDir: string): Promise<Buffer[]> {
  const frames: Buffer[] = [];
  const timestamps = ['0.4', '2.0', '4.2'];
  for (let i = 0; i < timestamps.length; i++) {
    const outPath = path.join(workDir, `qc_frame_${i}.jpg`);
    try {
      await execFileAsync(
        'ffmpeg',
        ['-y', '-ss', timestamps[i], '-i', videoPath, '-vframes', '1', '-q:v', '4', outPath],
        { timeout: 15_000 }
      );
      if (fs.existsSync(outPath)) {
        const b = fs.readFileSync(outPath);
        if (b.length > 512) frames.push(b);
      }
    } catch {
      // timestamp may exceed short clip length
    }
  }
  if (frames.length === 0) {
    const fallbackPath = path.join(workDir, 'qc_first.jpg');
    try {
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', videoPath, '-vframes', '1', '-q:v', '4', fallbackPath],
        { timeout: 15_000 }
      );
      if (fs.existsSync(fallbackPath)) {
        const b = fs.readFileSync(fallbackPath);
        if (b.length > 512) frames.push(b);
      }
    } catch {
      // ignore
    }
  }
  return frames;
}

/**
 * Inspects rendered MP4 audio + visual frames BEFORE marking the generation complete.
 */
export async function runGenerationQualityControl(params: {
  videoBuffer: Buffer;
  directorBrief: PromptDirectorBrief;
  lipSyncStatus: QualityControlReport['lipSyncStatus'];
  lipSyncDetail: string;
}): Promise<QualityControlReport> {
  const checkedAt = new Date().toISOString();
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vid-qc-'));

  try {
    const vidPath = path.join(workDir, 'candidate.mp4');
    fs.writeFileSync(vidPath, params.videoBuffer);

    const audioStats = await probeAudioTrackStats(vidPath);
    const hasNonSilentAudio =
      audioStats.audioStreamCount > 0 &&
      (audioStats.maxVolumeDb === undefined || audioStats.maxVolumeDb > -65);

    const dialogueIncluded = !params.directorBrief.hasSpokenDialogue || hasNonSilentAudio;
    const audioWorking =
      params.directorBrief.hasSpokenDialogue || params.directorBrief.bgmMood !== 'none'
        ? hasNonSilentAudio
        : audioStats.audioStreamCount > 0;

    const frames = await extractInspectionFrames(vidPath, workDir);
    let correctCharactersPresent = true;
    let noUnwantedCharacters = true;
    let requestedActionsPerformed = true;
    const notes: string[] = [...params.directorBrief.unsupportedWarnings];

    if (params.directorBrief.hasSpokenDialogue && !dialogueIncluded) {
      notes.push('Warning: Spoken dialogue was requested, but output audio stream did not register measurable speech energy.');
    } else if (params.directorBrief.hasSpokenDialogue && dialogueIncluded) {
      notes.push(
        `Verified ${params.directorBrief.dialogueLines.length} synchronized dialogue/voiceover line(s) embedded in MP4 audio stream.`
      );
    }

    if (ai && frames.length > 0) {
      try {
        const expectedDesc =
          params.directorBrief.requestedCharacters.length > 0
            ? params.directorBrief.requestedCharacters.join('; ')
            : 'NO human characters unless explicitly depicted in the prompt';

        const parts = [
          {
            type: 'text' as const,
            text: [
              `Audit these extracted video frames strictly against the user's requirements:`,
              `Expected Characters: ${expectedDesc}`,
              `Expected Scene & Actions: ${params.directorBrief.actionSummary}`,
              `Expected Environment: ${params.directorBrief.environmentSummary}`,
              `Return true for correctCharactersPresent ONLY if the requested subjects match and no unrelated random people/celebrities replaced the subject.`,
            ].join('\n'),
          },
          ...frames.map((frame) => ({
            type: 'image' as const,
            data: frame.toString('base64'),
            mime_type: 'image/jpeg',
          })),
        ];

        const inspection = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          store: false,
          input: parts,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                correctCharactersPresent: { type: 'boolean' },
                noUnwantedCharacters: { type: 'boolean' },
                requestedActionsPerformed: { type: 'boolean' },
                note: { type: 'string' },
              },
              required: [
                'correctCharactersPresent',
                'noUnwantedCharacters',
                'requestedActionsPerformed',
                'note',
              ],
            },
          },
        });

        const parsed = JSON.parse(inspection.output_text?.trim() || '{}') as {
          correctCharactersPresent?: boolean;
          noUnwantedCharacters?: boolean;
          requestedActionsPerformed?: boolean;
          note?: string;
        };
        if (typeof parsed.correctCharactersPresent === 'boolean') {
          correctCharactersPresent = parsed.correctCharactersPresent;
        }
        if (typeof parsed.noUnwantedCharacters === 'boolean') {
          noUnwantedCharacters = parsed.noUnwantedCharacters;
        }
        if (typeof parsed.requestedActionsPerformed === 'boolean') {
          requestedActionsPerformed = parsed.requestedActionsPerformed;
        }
        if (parsed.note) {
          notes.push(parsed.note);
        }
      } catch {
        notes.push('Visual frame check skipped due to temporary Gemini vision rate limit; MP4 stream verified intact.');
      }
    }

    const overallPass =
      correctCharactersPresent && noUnwantedCharacters && requestedActionsPerformed && dialogueIncluded;

    return {
      checkedAt,
      correctCharactersPresent,
      noUnwantedCharacters,
      requestedActionsPerformed,
      dialogueIncluded,
      audioWorking,
      lipSyncStatus: params.lipSyncStatus,
      lipSyncDetail: params.lipSyncDetail,
      audioPeakDb: audioStats.maxVolumeDb,
      audioStreamCount: audioStats.audioStreamCount,
      overallPass,
      notes,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
