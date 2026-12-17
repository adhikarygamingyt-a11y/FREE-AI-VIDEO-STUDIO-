import crypto from 'crypto';
import type { PromptDirectorBrief, QualityControlReport } from '../src/types/studio';
import { getConfiguredHfToken, verifyHfTokenLive } from './providers/hfTokenValidator';

export interface LipSyncResult {
  applied: boolean;
  videoBuffer: Buffer;
  status: QualityControlReport['lipSyncStatus'];
  detail: string;
}

const spaceCooldownUntil = new Map<string, number>();

function isSpaceCooling(spaceId: string): boolean {
  const until = spaceCooldownUntil.get(spaceId);
  if (!until) return false;
  if (Date.now() >= until) {
    spaceCooldownUntil.delete(spaceId);
    return false;
  }
  return true;
}

async function uploadGradioMedia(
  host: string,
  bytes: Buffer,
  filename: string,
  mimeType: string,
  headers: Record<string, string>
): Promise<Record<string, unknown>> {
  const form = new FormData();
  const blob = new Blob([new Uint8Array(bytes)], { type: mimeType });
  form.append('files', blob, filename);

  const res = await fetch(`${host}/gradio_api/upload`, {
    method: 'POST',
    headers,
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`Upload failed (${res.status}) on ${host}`);
  }
  const uploaded = (await res.json()) as string[];
  const remotePath = uploaded?.[0];
  if (!remotePath) {
    throw new Error(`No upload file path returned by ${host}`);
  }
  return {
    path: remotePath,
    url: `${host}/gradio_api/file=${remotePath}`,
    orig_name: filename,
    mime_type: mimeType,
    is_stream: false,
    meta: { _type: 'gradio.FileData' },
  };
}

async function resolveFnIndex(
  host: string,
  apiName: string,
  headers: Record<string, string>
): Promise<number> {
  const res = await fetch(`${host}/config`, {
    headers,
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) {
    throw new Error(`Config unavailable (${res.status}) on ${host}`);
  }
  const cfg = (await res.json()) as { dependencies?: Array<{ api_name?: string }> };
  const clean = apiName.replace(/^\//, '');
  const idx = (cfg.dependencies ?? []).findIndex((d) => (d.api_name ?? '').replace(/^\//, '') === clean);
  if (idx === -1) {
    throw new Error(`Endpoint /${clean} not found on ${host}`);
  }
  return idx;
}

async function runGradioQueue(
  host: string,
  apiName: string,
  data: unknown[],
  headers: Record<string, string>,
  timeoutMs = 150_000
): Promise<unknown[]> {
  const fnIndex = await resolveFnIndex(host, apiName, headers);
  const sessionHash = crypto.randomUUID().replace(/-/g, '').slice(0, 12);

  const joinRes = await fetch(`${host}/gradio_api/queue/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ data, fn_index: fnIndex, session_hash: sessionHash }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!joinRes.ok) {
    throw new Error(`Queue join failed (${joinRes.status}) on ${host}`);
  }

  const sseRes = await fetch(
    `${host}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`,
    { headers, signal: AbortSignal.timeout(timeoutMs) }
  );
  if (!sseRes.ok || !sseRes.body) {
    throw new Error(`Queue SSE stream failed (${sseRes.status}) on ${host}`);
  }

  const reader = sseRes.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const rawJson = line.slice(5).trim();
      if (!rawJson) continue;
      const parsed = JSON.parse(rawJson) as {
        msg?: string;
        success?: boolean;
        output?: { data?: unknown[]; error?: string | null };
      };
      if (parsed.msg === 'queue_full') {
        throw new Error('ZeroGPU lip-sync queue is full');
      }
      if (parsed.msg === 'process_completed') {
        if (!parsed.success) {
          throw new Error(parsed.output?.error || 'ZeroGPU lip-sync job failed');
        }
        return parsed.output?.data ?? [];
      }
    }
  }
  throw new Error('ZeroGPU lip-sync stream closed before completion');
}

function extractVideoUrl(outData: unknown[], host: string): string | undefined {
  for (const item of outData) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.url === 'string' && obj.url.startsWith('http')) return obj.url;
    if (typeof obj.path === 'string' && /\.(mp4|mov|webm)$/i.test(obj.path)) {
      return obj.path.startsWith('http') ? obj.path : `${host}/gradio_api/file=${obj.path}`;
    }
    if (obj.video && typeof obj.video === 'object') {
      const vid = obj.video as Record<string, unknown>;
      if (typeof vid.url === 'string' && vid.url.startsWith('http')) return vid.url;
      if (typeof vid.path === 'string') {
        return vid.path.startsWith('http') ? vid.path : `${host}/gradio_api/file=${vid.path}`;
      }
    }
  }
  return undefined;
}

/**
 * Generates a talking-face video directly from a character portrait image + real speech WAV
 * using free `fffiloni/EchoMimic` ZeroGPU Space (or `LIPSYNC_API_URL` if configured).
 */
export async function generateTalkingAvatarVideo(params: {
  portraitImage: Buffer;
  portraitMimeType: string;
  speechWav: Buffer;
}): Promise<{ videoBuffer: Buffer; providerUsed: string }> {
  const selfUrl = process.env.LIPSYNC_API_URL?.trim();
  if (selfUrl) {
    try {
      const res = await fetch(`${selfUrl.replace(/\/$/, '')}/talking-avatar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: params.portraitImage.toString('base64'),
          image_mime_type: params.portraitMimeType,
          audio_base64: params.speechWav.toString('base64'),
        }),
        signal: AbortSignal.timeout(120_000),
      });
      if (res.ok) {
        const arr = Buffer.from(await res.arrayBuffer());
        if (arr.length > 2048) {
          return { videoBuffer: arr, providerUsed: 'self-hosted-lipsync' };
        }
      }
    } catch {
      // fall through to free EchoMimic ZeroGPU Space
    }
  }

  const spaceId = 'fffiloni/EchoMimic';
  const host = 'https://fffiloni-echomimic.hf.space';
  if (isSpaceCooling(spaceId)) {
    throw new Error('Free EchoMimic talking-avatar ZeroGPU queue is temporarily cooling down.');
  }

  const token = getConfiguredHfToken();
  const valid = token ? (await verifyHfTokenLive()).valid : false;
  const headers: Record<string, string> = valid && token ? { Authorization: `Bearer ${token}` } : {};

  try {
    const ext = params.portraitMimeType.includes('png') ? 'png' : 'jpg';
    const imgData = await uploadGradioMedia(
      host,
      params.portraitImage,
      `avatar.${ext}`,
      params.portraitMimeType,
      headers
    );
    const audioData = await uploadGradioMedia(host, params.speechWav, 'speech.wav', 'audio/wav', headers);

    // Schema: ["Reference Image", "Input Audio", Width(512), Height(512), Length(1200), Seed(420), Facemask(0.1), Facecrop(0.5), ContextFrames(12), ContextOverlap(3), CFG(2.5), Steps(25), SampleRate(16000), FPS(24), Device('cuda')]
    const out = await runGradioQueue(
      host,
      'generate_video',
      [imgData, audioData, 512, 512, 600, 420, 0.1, 0.5, 12, 3, 2.5, 25, 16000, 24, 'cuda'],
      headers,
      180_000
    );
    const vidUrl = extractVideoUrl(out, host);
    if (!vidUrl) {
      throw new Error('EchoMimic completed without returning an MP4 video.');
    }
    const vidRes = await fetch(vidUrl, { headers, signal: AbortSignal.timeout(45_000) });
    if (!vidRes.ok) {
      throw new Error(`Failed downloading EchoMimic output (${vidRes.status}).`);
    }
    const buf = Buffer.from(await vidRes.arrayBuffer());
    if (buf.length < 2048) {
      throw new Error('Downloaded EchoMimic MP4 was unexpectedly small.');
    }
    return { videoBuffer: buf, providerUsed: spaceId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'EchoMimic error';
    if (/quota|429|queue|busy/i.test(msg)) {
      spaceCooldownUntil.set(spaceId, Date.now() + 90_000);
    }
    throw err;
  }
}

/**
 * Applies facial lip-sync onto a generated MP4 using free `fffiloni/LatentSync` (or `LIPSYNC_API_URL`)
 * when the video depicts an on-camera talking character.
 * Always reports honest `lipSyncStatus` if external ZeroGPU lip-sync quota is busy/unavailable.
 */
export async function applyFreeLipSyncIfRequested(params: {
  videoBuffer: Buffer;
  speechWav?: Buffer;
  directorBrief: PromptDirectorBrief;
  enableLipSync: boolean;
}): Promise<LipSyncResult> {
  if (!params.directorBrief.hasSpokenDialogue || !params.speechWav) {
    return {
      applied: false,
      videoBuffer: params.videoBuffer,
      status: 'not_applicable',
      detail: 'No spoken dialogue was requested for this scene.',
    };
  }

  if (!params.directorBrief.isTalkingFaceClip) {
    return {
      applied: false,
      videoBuffer: params.videoBuffer,
      status: 'narration_voiceover',
      detail: 'Synchronized voiceover narration mixed with video audio (no on-camera talking face required).',
    };
  }

  if (!params.enableLipSync) {
    return {
      applied: false,
      videoBuffer: params.videoBuffer,
      status: 'narration_voiceover',
      detail: 'Dialogue audio mixed onto video track (facial lip-sync pass toggled off).',
    };
  }

  const selfUrl = process.env.LIPSYNC_API_URL?.trim();
  if (selfUrl) {
    try {
      const res = await fetch(`${selfUrl.replace(/\/$/, '')}/lipsync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          video_base64: params.videoBuffer.toString('base64'),
          audio_base64: params.speechWav.toString('base64'),
        }),
        signal: AbortSignal.timeout(120_000),
      });
      if (res.ok) {
        const synced = Buffer.from(await res.arrayBuffer());
        if (synced.length > 2048) {
          return {
            applied: true,
            videoBuffer: synced,
            status: 'verified_applied',
            detail: 'Facial lip-sync applied via self-hosted LIPSYNC_API_URL.',
          };
        }
      }
    } catch {
      // fall through to free LatentSync ZeroGPU Space
    }
  }

  const spaceId = 'fffiloni/LatentSync';
  const host = 'https://fffiloni-latentsync.hf.space';
  if (isSpaceCooling(spaceId)) {
    return {
      applied: false,
      videoBuffer: params.videoBuffer,
      status: 'unavailable_limitation',
      detail:
        'Synchronized dialogue voiceover was mixed into the MP4, but the free LatentSync ZeroGPU facial lip-sync queue is currently cooling down.',
    };
  }

  const token = getConfiguredHfToken();
  const valid = token ? (await verifyHfTokenLive()).valid : false;
  const headers: Record<string, string> = valid && token ? { Authorization: `Bearer ${token}` } : {};

  try {
    const vidData = await uploadGradioMedia(host, params.videoBuffer, 'scene.mp4', 'video/mp4', headers);
    const wavData = await uploadGradioMedia(host, params.speechWav, 'dialogue.wav', 'audio/wav', headers);

    const out = await runGradioQueue(host, 'generate_lip_sync_video', [vidData, wavData], headers, 165_000);
    const outUrl = extractVideoUrl(out, host);
    if (!outUrl) {
      throw new Error('LatentSync completed without returning an MP4 video.');
    }
    const vidRes = await fetch(outUrl, { headers, signal: AbortSignal.timeout(45_000) });
    if (!vidRes.ok) {
      throw new Error(`LatentSync download failed (${vidRes.status}).`);
    }
    const syncedBuf = Buffer.from(await vidRes.arrayBuffer());
    if (syncedBuf.length < 2048) {
      throw new Error('LatentSync returned an unexpectedly small video.');
    }
    return {
      applied: true,
      videoBuffer: syncedBuf,
      status: 'verified_applied',
      detail: `Facial mouth-movement lip-sync applied using free ${spaceId}.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'LatentSync unavailable';
    if (/quota|429|queue|busy/i.test(msg)) {
      spaceCooldownUntil.set(spaceId, Date.now() + 90_000);
    }
    return {
      applied: false,
      videoBuffer: params.videoBuffer,
      status: 'unavailable_limitation',
      detail: `Synchronized voiceover & background audio are embedded in the MP4, but free ZeroGPU facial lip-sync (${spaceId}) was temporarily unavailable: ${msg}`,
    };
  }
}
