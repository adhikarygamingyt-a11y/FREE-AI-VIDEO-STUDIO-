import fs from 'fs';
import path from 'path';
import type { GenerationMode, VideoSceneRecord } from '../src/types/studio';
import { buildSceneStoryboard, formatRetryAfterLabel } from '../src/utils/studioLogic';
import type { StudioStore } from './store';
import { VIDEOS_DIR } from './store';
import { providerRegistry } from './providers/registry';
import {
  ProviderFailureError,
  type ProviderGenerationRequest,
  type ProviderGenerationResult,
  type VideoProviderAdapter,
} from './providers/types';
import { extractLastFrame, stitchClipsToTargetDuration } from './videoStitcher';

export interface QueuedImageInput {
  imageBytes?: Buffer;
  imageMimeType?: string;
}

export interface QueueRetryOptions {
  maxTransientRetries?: number;
  backoffBaseMs?: number;
}

interface FallbackCandidate {
  modelId: string;
  modelName: string;
  adapter: VideoProviderAdapter;
  isFallbackModel: boolean;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientRetryableCode(code: string): boolean {
  return code === 'rate_limited' || code === 'busy' || code === 'timeout';
}

export class VideoQueueEngine {
  private readonly store: StudioStore;
  private readonly pendingImages = new Map<string, QueuedImageInput>();
  private readonly customResolver?: (modelId: string, mode: GenerationMode) => VideoProviderAdapter[];
  private readonly maxTransientRetries: number;
  private readonly backoffBaseMs: number;
  private isProcessing = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    store: StudioStore,
    customResolver?: (
      modelId: string,
      modeOrProviderId: GenerationMode | string
    ) => VideoProviderAdapter | VideoProviderAdapter[] | undefined,
    retryOptions?: QueueRetryOptions
  ) {
    this.store = store;
    this.maxTransientRetries = Math.max(0, Math.min(4, retryOptions?.maxTransientRetries ?? 2));
    this.backoffBaseMs = Math.max(0, Math.min(10_000, retryOptions?.backoffBaseMs ?? 1000));
    if (customResolver) {
      this.customResolver = (modelId, mode) => {
        const res = customResolver(modelId, mode);
        if (Array.isArray(res)) return res;
        return res ? [res] : [];
      };
    }
  }

  attachImagePayload(generationId: string, payload: QueuedImageInput) {
    this.pendingImages.set(generationId, payload);
  }

  start(pollIntervalMs = 1500) {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.processNext();
    }, pollIntervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private getFreeAdaptersForModel(modelId: string, mode: GenerationMode): VideoProviderAdapter[] {
    if (this.customResolver) {
      return this.customResolver(modelId, mode).filter((a) => a.isFree && !a.requiresBilling);
    }
    return providerRegistry
      .getFreeProviderChainForModel(modelId, mode)
      .filter((a) => this.store.isProviderEnabled(a.providerId));
  }

  /**
   * Executes a single scene call with short exponential backoff on transient busy/timeout/429 errors
   * before yielding to the outer multi-provider fallback loop.
   */
  private async generateWithTransientBackoff(
    candidate: FallbackCandidate,
    req: ProviderGenerationRequest,
    generationId: string,
    userId: string
  ): Promise<ProviderGenerationResult> {
    let attempt = 0;
    while (true) {
      try {
        return await candidate.adapter.generateVideo(req);
      } catch (err) {
        if (!(err instanceof ProviderFailureError)) {
          throw err;
        }
        const canRetrySameProvider =
          attempt < this.maxTransientRetries &&
          isTransientRetryableCode(err.code) &&
          (!err.retryAfterSeconds || err.retryAfterSeconds <= 8);

        if (!canRetrySameProvider) {
          throw err;
        }

        const waitMs = err.retryAfterSeconds
          ? Math.min(8000, err.retryAfterSeconds * 1000)
          : this.backoffBaseMs * Math.pow(2, attempt);

        attempt += 1;
        this.store.appendLog({
          generationId,
          userId,
          modelId: candidate.modelId,
          level: 'warn',
          message: `${candidate.modelName} (${candidate.adapter.providerId}) transient ${err.code} — retrying attempt ${attempt}/${this.maxTransientRetries} in ${waitMs}ms while preserving prompt and output parameters.`,
        });
        await sleep(waitMs);
      }
    }
  }

  async processNext(): Promise<boolean> {
    if (this.isProcessing) return false;
    const queued = this.store.getQueuedItems();
    if (queued.length === 0) return false;

    const item = queued[0];
    const generation = this.store.getGeneration(item.generationId);
    if (!generation) {
      this.store.failGenerationAndRestoreCredits(item.id, 'Generation metadata missing.');
      return true;
    }

    this.isProcessing = true;
    try {
      this.store.markQueueProcessing(item.id, 15);

      const candidates: FallbackCandidate[] = [];
      for (const adapter of this.getFreeAdaptersForModel(generation.modelId, generation.mode)) {
        candidates.push({
          modelId: generation.modelId,
          modelName: generation.modelName,
          adapter,
          isFallbackModel: false,
        });
      }

      // Cross-model free fallback candidates preserving mode, resolution, aspectRatio, duration, and prompt/voiceover
      if (generation.autoFallback !== false) {
        for (const altModel of this.store.getFreeFallbackModelsForGeneration(generation)) {
          for (const adapter of this.getFreeAdaptersForModel(altModel.id, generation.mode)) {
            candidates.push({
              modelId: altModel.id,
              modelName: altModel.name,
              adapter,
              isFallbackModel: true,
            });
          }
        }
      }

      if (candidates.length === 0) {
        throw new Error('All free GPU providers are currently busy. Please try again later.');
      }

      const imageInput = this.pendingImages.get(generation.id);
      const failureNotes: string[] = [];
      let shortestRetryAfterSeconds: number | undefined;

      const trackRetryAfter = (sec?: number | null) => {
        if (typeof sec === 'number' && Number.isFinite(sec) && sec > 0) {
          const rounded = Math.ceil(sec);
          if (shortestRetryAfterSeconds === undefined || rounded < shortestRetryAfterSeconds) {
            shortestRetryAfterSeconds = rounded;
          }
        }
      };

      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        const health = candidate.adapter.checkHealth(candidate.modelId, generation.mode);
        if (!health.isFree || health.requiresBilling) {
          continue;
        }
        // Skip explicitly non-configured/billing/offline/cooling providers cleanly without losing the job
        if (!health.configured) {
          failureNotes.push(`${candidate.modelName} (${candidate.adapter.providerId}): ${health.message}`);
          continue;
        }
        if (health.verified && !health.operational) {
          trackRetryAfter(health.retryAfterSeconds);
          failureNotes.push(`${candidate.modelName} (${candidate.adapter.providerId}): ${health.message}`);
          continue;
        }

        if (candidate.isFallbackModel || i > 0) {
          this.store.appendLog({
            generationId: generation.id,
            userId: generation.userId,
            modelId: candidate.modelId,
            level: 'warn',
            message: candidate.isFallbackModel
              ? `Switching to free open-source model ${candidate.modelName} via ${candidate.adapter.providerId} (preserving prompt, ${generation.durationSeconds}s, ${generation.aspectRatio}, ${generation.resolution}).`
              : `Switching ${candidate.modelName} to backup free provider ${candidate.adapter.providerId} (preserving prompt, ${generation.durationSeconds}s, ${generation.aspectRatio}, ${generation.resolution}).`,
          });
        }

        try {
          const modelCfg = this.store.getModel(candidate.modelId);
          const nativeClipLimit = modelCfg?.nativeClipSeconds ?? 6;
          const isSelfHosted = candidate.adapter.providerId === 'self-hosted';
          const segmentSeconds = isSelfHosted
            ? Math.min(50, generation.durationSeconds)
            : Math.min(nativeClipLimit, generation.durationSeconds);

          // Always rebuild storyboard from original preserved generation.prompt & style so fallback keeps Hindi voiceover/dialogue verbatim
          const scenes: VideoSceneRecord[] = buildSceneStoryboard(
            generation.prompt,
            generation.style,
            generation.durationSeconds,
            nativeClipLimit
          ).map((s) => ({ ...s, status: 'pending' }));

          scenes[0].status = 'processing';
          scenes[0].modelId = candidate.modelId;
          scenes[0].providerId = candidate.adapter.providerId;
          this.store.updateGenerationScenes(generation.id, scenes, 0, 20);

          const firstResult = await this.generateWithTransientBackoff(
            candidate,
            {
              generationId: generation.id,
              modelId: candidate.modelId,
              mode: generation.mode,
              prompt: scenes[0].prompt,
              resolution: generation.resolution,
              aspectRatio: generation.aspectRatio,
              durationSeconds: segmentSeconds,
              imageBytes: imageInput?.imageBytes,
              imageMimeType: imageInput?.imageMimeType,
            },
            generation.id,
            generation.userId
          );

          if (!firstResult.videoBuffer || firstResult.videoBuffer.length < 1024) {
            throw new ProviderFailureError(
              'provider_offline',
              'Provider returned an empty or invalid MP4 payload.',
              candidate.adapter.providerId
            );
          }

          scenes[0].status = 'completed';
          const clips: Buffer[] = [firstResult.videoBuffer];
          let finalBuffer = firstResult.videoBuffer;

          this.store.updateGenerationScenes(
            generation.id,
            scenes,
            1,
            scenes.length === 1 ? 85 : 35
          );

          // Extended / Long-form scene-by-scene chaining up to 20m 50s
          if (generation.durationSeconds > segmentSeconds || scenes.length > 1) {
            let prevClip = firstResult.videoBuffer;
            let completedCount = 1;

            for (let sIdx = 1; sIdx < scenes.length; sIdx++) {
              const scene = scenes[sIdx];
              scene.status = 'processing';
              scene.modelId = candidate.modelId;
              scene.providerId = candidate.adapter.providerId;
              this.store.updateGenerationScenes(
                generation.id,
                scenes,
                completedCount,
                35 + Math.round((sIdx / scenes.length) * 50)
              );

              try {
                const canChainI2V = Boolean(modelCfg?.supportsImageToVideo);
                const continuationFrame = canChainI2V
                  ? await extractLastFrame(prevClip)
                  : undefined;

                const sceneMode: GenerationMode =
                  continuationFrame && canChainI2V ? 'image-to-video' : generation.mode;

                const nextRes = await this.generateWithTransientBackoff(
                  candidate,
                  {
                    generationId: `${generation.id}_s${scene.sceneIndex}`,
                    modelId: candidate.modelId,
                    mode: sceneMode,
                    prompt: scene.prompt,
                    resolution: generation.resolution,
                    aspectRatio: generation.aspectRatio,
                    durationSeconds: segmentSeconds,
                    imageBytes: continuationFrame ?? imageInput?.imageBytes,
                    imageMimeType: continuationFrame ? 'image/jpeg' : imageInput?.imageMimeType,
                  },
                  generation.id,
                  generation.userId
                );

                if (nextRes.videoBuffer && nextRes.videoBuffer.length >= 1024) {
                  clips.push(nextRes.videoBuffer);
                  prevClip = nextRes.videoBuffer;
                  scene.status = 'completed';
                  completedCount += 1;
                } else {
                  scene.status = 'failed';
                  scene.errorMessage = 'Empty scene segment returned.';
                }
                this.store.updateGenerationScenes(
                  generation.id,
                  scenes,
                  completedCount,
                  35 + Math.round(((sIdx + 1) / scenes.length) * 50)
                );
              } catch (chainErr) {
                const chainMsg =
                  chainErr instanceof Error ? chainErr.message : 'Continuation quota hit';
                scene.status = 'failed';
                scene.errorMessage = chainMsg;
                for (let rem = sIdx + 1; rem < scenes.length; rem++) {
                  scenes[rem].status = 'failed';
                  scenes[rem].errorMessage = 'Skipped due to upstream quota limit.';
                }
                this.store.updateGenerationScenes(generation.id, scenes, completedCount, 85);
                this.store.appendLog({
                  generationId: generation.id,
                  userId: generation.userId,
                  modelId: candidate.modelId,
                  level: 'warn',
                  message: `Scene ${scene.sceneIndex} continuation paused (${chainMsg}); stitching ${clips.length} generated AI scene(s) cleanly via FFmpeg.`,
                });
                break;
              }
            }

            this.store.updateQueueProgress(item.id, 90);
            finalBuffer = await stitchClipsToTargetDuration(clips, generation.durationSeconds);
          }

          const targetPath = path.resolve(VIDEOS_DIR, `${generation.id}.mp4`);
          if (!targetPath.startsWith(VIDEOS_DIR + path.sep)) {
            throw new Error('Invalid video storage path.');
          }
          if (!fs.existsSync(VIDEOS_DIR)) {
            fs.mkdirSync(VIDEOS_DIR, { recursive: true });
          }
          fs.writeFileSync(targetPath, finalBuffer);

          const switchedModel = candidate.modelId !== generation.originalModelId;
          const switchedProvider = candidate.adapter.providerId !== generation.providerId;
          const fallbackReason = switchedModel
            ? `Switched from ${generation.modelName} to free open-source ${candidate.modelName} (${candidate.adapter.providerId}) due to upstream GPU quota/availability.`
            : switchedProvider
            ? `Rendered on backup free provider (${candidate.adapter.providerId}) after primary ${generation.modelName} endpoint was busy.`
            : undefined;

          this.store.completeGeneration(item.id, `/api/videos/${generation.id}/stream`, {
            actualModelId: candidate.modelId,
            actualModelName: candidate.modelName,
            actualProviderId: firstResult.providerId ?? candidate.adapter.providerId,
            fallbackReason,
          });
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Upstream provider error.';
          const statusHint =
            err instanceof ProviderFailureError
              ? err.code === 'quota_exhausted' || err.code === 'rate_limited'
                ? 'quota_exhausted'
                : err.code === 'busy' || err.code === 'timeout'
                ? 'busy'
                : err.code === 'api_key_required'
                ? 'api_key_required'
                : err.code === 'provider_offline'
                ? 'offline'
                : undefined
              : undefined;
          const retrySec = err instanceof ProviderFailureError ? err.retryAfterSeconds : undefined;
          trackRetryAfter(retrySec);
          this.store.recordProviderFailure(candidate.adapter.providerId, msg, statusHint, retrySec);
          failureNotes.push(`${candidate.modelName} (${candidate.adapter.providerId}): ${msg}`);
        }
      }

      const retryLabel = formatRetryAfterLabel(shortestRetryAfterSeconds);
      const summary = retryLabel
        ? `All free GPU providers are currently busy. Please try again later. (${retryLabel})`
        : 'All free GPU providers are currently busy. Please try again later.';

      this.store.failGenerationAndRestoreCredits(item.id, summary);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected provider error.';
      this.store.failGenerationAndRestoreCredits(item.id, message);
    } finally {
      this.pendingImages.delete(generation.id);
      this.isProcessing = false;
    }
    return true;
  }
}
