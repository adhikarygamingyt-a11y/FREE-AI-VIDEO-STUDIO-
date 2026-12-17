import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AspectRatio, GeneratedImageRecord, ImageStyleId } from '../src/types/studio';
import { IMAGE_STYLES } from '../src/utils/studioLogic';
import { getConfiguredHfToken, verifyHfTokenLive } from './providers/hfTokenValidator';

export const IMAGES_DIR = path.resolve(process.cwd(), 'storage', 'images');

export function resolveImageDimensions(aspectRatio: AspectRatio): { width: number; height: number } {
  switch (aspectRatio) {
    case '9:16':
      return { width: 576, height: 1024 };
    case '4:5':
      return { width: 768, height: 960 };
    case '1:1':
      return { width: 1024, height: 1024 };
    case '16:9':
    default:
      return { width: 1024, height: 576 };
  }
}

function detectImageExtension(buf: Buffer): { ext: 'png' | 'jpg' | 'webp'; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

async function resolveFnIndex(
  host: string,
  apiName: string,
  headers: Record<string, string>
): Promise<number> {
  const res = await fetch(`${host}/config`, { headers, signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`Space config unavailable (${res.status}) on ${host}`);
  const cfg = (await res.json()) as { dependencies?: Array<{ api_name?: string }> };
  const clean = apiName.replace(/^\//, '');
  const idx = (cfg.dependencies ?? []).findIndex((d) => (d.api_name ?? '').replace(/^\//, '') === clean);
  if (idx === -1) throw new Error(`Endpoint /${clean} missing on ${host}`);
  return idx;
}

async function uploadImageToGradio(
  host: string,
  bytes: Buffer,
  mimeType: string,
  headers: Record<string, string>
): Promise<Record<string, unknown>> {
  const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
  const form = new FormData();
  form.append('files', new Blob([new Uint8Array(bytes)], { type: mimeType }), `source.${ext}`);
  const res = await fetch(`${host}/gradio_api/upload`, {
    method: 'POST',
    headers,
    body: form,
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Failed uploading source image (${res.status}) to ${host}`);
  const paths = (await res.json()) as string[];
  if (!paths?.[0]) throw new Error('Space upload did not return a file path.');
  return {
    path: paths[0],
    url: `${host}/gradio_api/file=${paths[0]}`,
    orig_name: `source.${ext}`,
    mime_type: mimeType,
    is_stream: false,
    meta: { _type: 'gradio.FileData' },
  };
}

function extractImageUrlFromGradioOutput(outData: unknown[], host: string): string | undefined {
  for (const item of outData) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.url === 'string' && obj.url.startsWith('http')) return obj.url;
    if (typeof obj.path === 'string' && /\.(png|jpg|jpeg|webp)$/i.test(obj.path)) {
      return obj.path.startsWith('http') ? obj.path : `${host}/gradio_api/file=${obj.path}`;
    }
    if (obj.image && typeof obj.image === 'object') {
      const im = obj.image as Record<string, unknown>;
      if (typeof im.url === 'string' && im.url.startsWith('http')) return im.url;
      if (typeof im.path === 'string') {
        return im.path.startsWith('http') ? im.path : `${host}/gradio_api/file=${im.path}`;
      }
    }
  }
  return undefined;
}

async function runGradioImageSpace(
  host: string,
  apiName: string,
  data: unknown[],
  headers: Record<string, string>
): Promise<Buffer> {
  const fnIndex = await resolveFnIndex(host, apiName, headers);
  const sessionHash = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const joinRes = await fetch(`${host}/gradio_api/queue/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ data, fn_index: fnIndex, session_hash: sessionHash }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!joinRes.ok) {
    throw new Error(`Free image Space ${host} rejected request (${joinRes.status}).`);
  }
  const sseRes = await fetch(
    `${host}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`,
    { headers, signal: AbortSignal.timeout(95_000) }
  );
  if (!sseRes.ok || !sseRes.body) {
    throw new Error(`Free image Space ${host} stream unavailable (${sseRes.status}).`);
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
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      const parsed = JSON.parse(jsonStr) as {
        msg?: string;
        success?: boolean;
        output?: { data?: unknown[]; error?: string | null };
      };
      if (parsed.msg === 'queue_full') {
        throw new Error(`Free ZeroGPU queue on ${host} is currently full.`);
      }
      if (parsed.msg === 'process_completed') {
        if (!parsed.success) {
          throw new Error(parsed.output?.error || `ZeroGPU image job failed on ${host}`);
        }
        const imgUrl = extractImageUrlFromGradioOutput(parsed.output?.data ?? [], host);
        if (!imgUrl) {
          throw new Error(`Space ${host} finished without returning an image file.`);
        }
        const imgRes = await fetch(imgUrl, { headers, signal: AbortSignal.timeout(30_000) });
        if (!imgRes.ok) throw new Error(`Failed downloading generated image (${imgRes.status}).`);
        const raw = Buffer.from(await imgRes.arrayBuffer());
        if (!detectImageExtension(raw)) {
          throw new Error('Upstream returned an invalid image binary.');
        }
        return raw;
      }
    }
  }
  throw new Error(`Image Space ${host} closed stream prematurely.`);
}

export async function generateFreeAiImage(params: {
  userId: string;
  mode: 'text-to-image' | 'image-to-image';
  prompt: string;
  style: ImageStyleId;
  aspectRatio: AspectRatio;
  sourceImageBytes?: Buffer;
  sourceImageMimeType?: string;
  sourceFileName?: string;
  characterId?: string;
}): Promise<{ record: GeneratedImageRecord; filePath: string }> {
  const stylePreset = IMAGE_STYLES.find((s) => s.id === params.style) ?? IMAGE_STYLES[0];
  const fullPrompt = `${params.prompt.trim()}. ${stylePreset.promptDirective}. STRICT SUBJECT ACCURACY: Depict ONLY the exact requested subject(s) and characters, crisp fine details, zero watermark.`;
  const dims = resolveImageDimensions(params.aspectRatio);

  const token = getConfiguredHfToken();
  const valid = token ? (await verifyHfTokenLive()).valid : false;
  const headers: Record<string, string> = valid && token ? { Authorization: `Bearer ${token}` } : {};

  let imageBuffer: Buffer | null = null;
  let providerUsed = 'huggingface-spaces';
  let modelUsed = 'FLUX.1-schnell';
  const errors: string[] = [];

  // Optional free self-hosted GPU URL
  const selfHostedUrl = process.env.IMAGE_API_URL?.trim();
  if (selfHostedUrl) {
    try {
      const res = await fetch(`${selfHostedUrl.replace(/\/$/, '')}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: params.mode,
          prompt: fullPrompt,
          width: dims.width,
          height: dims.height,
          image_base64: params.sourceImageBytes?.toString('base64'),
        }),
        signal: AbortSignal.timeout(90_000),
      });
      if (res.ok) {
        const candidate = Buffer.from(await res.arrayBuffer());
        if (detectImageExtension(candidate)) {
          imageBuffer = candidate;
          providerUsed = 'self-hosted';
          modelUsed = 'Self-Hosted Image GPU';
        }
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Self-hosted image error');
    }
  }

  if (!imageBuffer && params.mode === 'image-to-image') {
    if (!params.sourceImageBytes || !params.sourceImageMimeType) {
      throw new Error('Source image file is required for Image-to-Image generation.');
    }

    const i2iSpaces = [
      {
        name: 'Qwen-Image-Edit',
        host: 'https://qwen-qwen-image-edit.hf.space',
        apiName: 'infer',
        buildArgs: (fileData: Record<string, unknown>) => [fileData, fullPrompt, 0, true, 4.0, 28, false],
      },
      {
        name: 'FLUX.1-Kontext-dev',
        host: 'https://black-forest-labs-flux-1-kontext-dev.hf.space',
        apiName: 'infer',
        buildArgs: (fileData: Record<string, unknown>) => [fileData, fullPrompt, 0, true, 2.5, 24],
      },
    ];

    for (const space of i2iSpaces) {
      try {
        const uploaded = await uploadImageToGradio(
          space.host,
          params.sourceImageBytes,
          params.sourceImageMimeType,
          headers
        );
        imageBuffer = await runGradioImageSpace(
          space.host,
          space.apiName,
          space.buildArgs(uploaded),
          headers
        );
        modelUsed = space.name;
        break;
      } catch (err) {
        errors.push(`${space.name}: ${err instanceof Error ? err.message : 'busy'}`);
      }
    }
  }

  if (!imageBuffer && params.mode === 'text-to-image') {
    const t2iSpaces = [
      {
        name: 'FLUX.1-schnell',
        host: 'https://black-forest-labs-flux-1-schnell.hf.space',
        apiName: 'infer',
        args: [fullPrompt, 0, true, dims.width, dims.height, 4],
      },
      {
        name: 'FLUX.1-merged',
        host: 'https://multimodalart-flux-1-merged.hf.space',
        apiName: 'infer',
        args: [fullPrompt, 0, true, dims.width, dims.height, 3.5, 8],
      },
    ];

    for (const space of t2iSpaces) {
      try {
        imageBuffer = await runGradioImageSpace(space.host, space.apiName, space.args, headers);
        modelUsed = space.name;
        break;
      } catch (err) {
        errors.push(`${space.name}: ${err instanceof Error ? err.message : 'busy'}`);
      }
    }
  }

  if (!imageBuffer) {
    throw new Error(
      `All free open-source GPU image providers are currently busy (${errors.slice(0, 2).join(' | ')}). Please try again shortly.`
    );
  }

  if (!fs.existsSync(IMAGES_DIR)) {
    fs.mkdirSync(IMAGES_DIR, { recursive: true });
  }
  const detected = detectImageExtension(imageBuffer) ?? { ext: 'png', mime: 'image/png' };
  const id = `img_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const filePath = path.resolve(IMAGES_DIR, `${id}.${detected.ext}`);
  if (!filePath.startsWith(IMAGES_DIR + path.sep)) {
    throw new Error('Invalid image storage path.');
  }
  fs.writeFileSync(filePath, imageBuffer);

  const record: GeneratedImageRecord = {
    id,
    userId: params.userId,
    mode: params.mode,
    prompt: params.prompt.trim(),
    style: params.style,
    aspectRatio: params.aspectRatio,
    width: dims.width,
    height: dims.height,
    providerId: providerUsed,
    modelName: modelUsed,
    imageUrl: `/api/images/${id}/stream`,
    sourceFileName: params.sourceFileName,
    characterId: params.characterId,
    downloadCount: 0,
    createdAt: new Date().toISOString(),
  };

  return { record, filePath };
}
