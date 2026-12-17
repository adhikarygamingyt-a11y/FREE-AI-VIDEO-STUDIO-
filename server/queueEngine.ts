import fs from 'fs';
import path from 'path';
import type { GenerationMode, VideoGenerationRecord, VideoSceneRecord } from '../src/types/studio';
import { buildSceneStoryboard, formatRetryAfterLabel } from '../src/utils/studioLogic';
import {
  generateTimedSubtitles,
  muxAudioIntoVideoMp4,
  saveAudioAssetToDisk,
  synthesizeDialogueTrackWav,
  synthesizeProceduralAudioBedWav,
} from './audioService';
import { analyzePromptForProduction } from './characterDirector';
import { IMAGES_DIR } from './imageService';
import { applyFreeLipSyncIfRequested } from './lipSyncService';
import { probeVideoDurationSeconds, runGenerationQualityControl } from './qualityControl';
import type { StudioStore } from './store';
import { VIDEOS_DIR } from './store';
import { providerRegistry } from './providers/registry';
import {
  ProviderFailureError,
  type ProviderGenerationRequest,
  type ProviderGenerationResult,
  type VideoProviderAdapter,
} from './providers/types';
import { applyVideoToVideoStyle } from './videoEditor';
import { extractLastFrame, stitchClipsToTargetDuration } from './videoStitcher';

export interface QueuedImageInput {
  imageBytes?: Buffer;
  imageMimeType?: string;
  lastFrameBytes?: Buffer;
  lastFrameMimeType?: string;
  referenceImages?: { imageBytes: Buffer; imageMimeType: string }[];
}

export interface QueuedVideoInput {
  videoBytes: Buffer;
  mimeType: string;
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

function resolveCharacterPortraitBytes(portraitImageId?: string): { imageBytes: Buffer; imageMimeType: string } | undefined {
  if (!portraitImageId || !fs.existsSync(IMAGES_DIR)) return undefined;
  for (const ext of ['png', 'jpg', 'webp'] as const) {
    const candidate = path.resolve(IMAGES_DIR, `${portraitImageId}.${ext}`);
    if (candidate.startsWith(IMAGES_DIR + path.sep) && fs.existsSync(candidate)) {
      return {
        imageBytes: fs.readFileSync(candidate),
        imageMimeType: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg',
      };
    }
  }
  return undefined;
}

export class VideoQueueEngine {
  private readonly store: StudioStore;
  private readonly pendingImages = new Map<string, QueuedImageInput>();
  private readonly pendingVideos = new Map<string, QueuedVideoInput>();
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

  attachVideoPayload(generationId: string, payload: QueuedVideoInput) {
    this.pendingVideos.set(generationId, payload);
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

  /**
   * Synthesizes synchronized Hindi/Bengali/English voiceover + procedural BGM/SFX, runs optional free lip-sync,
   * muxes audio into MP4, saves an AudioTrackRecord, and executes pre-completion Quality Control.
   */
  private async finalizeProductionPostProcessing(
    generation: VideoGenerationRecord,
    rawVideoBuffer: Buffer
  ): Promise<Buffer> {
    const charProfile = generation.characterId
      ? this.store.getCharacter(generation.characterId)
      : undefined;

    const brief =
      generation.directorBrief ??
      (await analyzePromptForProduction({
        prompt: generation.prompt,
        style: generation.style,
        character: charProfile,
        dialogueLanguage: generation.dialogueLanguage,
        dialogueGender: generation.dialogueGender,
        dialogueScript: generation.dialogueScript,
      }));

    for (const warn of brief.unsupportedWarnings) {
      this.store.appendLog({
        generationId: generation.id,
        userId: generation.userId,
        modelId: generation.modelId,
        level: 'warn',
        message: `Character Accuracy Notice: ${warn}`,
      });
    }

    let voiceWav: Buffer | undefined;
    let subtitleSrt: string | undefined;
    let audioTrackId: string | undefined;
    let voiceUsedLabel = '';

    const allowAudio = generation.includeAudio !== false;

    if (allowAudio && brief.hasSpokenDialogue && brief.dialogueLines.length > 0) {
      try {
        const ttsResult = await synthesizeDialogueTrackWav(
          brief.dialogueLines,
          generation.dialogueLanguage ?? 'en-US',
          generation.dialogueGender ?? 'female'
        );
        voiceWav = ttsResult.wavBuffer;
        voiceUsedLabel = ttsResult.voiceSummary;
        const subs = generateTimedSubtitles(
          ttsResult.combinedText,
          Math.max(generation.durationSeconds, ttsResult.durationSeconds)
        );
        subtitleSrt = subs.srt;

        const savedTrack = saveAudioAssetToDisk(generation.userId, {
          kind: 'dialogue-mix',
          title: `Voiceover — ${generation.prompt.slice(0, 48)}`,
          text: ttsResult.combinedText,
          language: brief.dialogueLines[0].language,
          gender: brief.dialogueLines[0].gender,
          voiceName: voiceUsedLabel,
          durationSeconds: ttsResult.durationSeconds,
          wavBuffer: ttsResult.wavBuffer,
        });
        this.store.saveAudioTrack(savedTrack);
        audioTrackId = savedTrack.id;

        this.store.appendLog({
          generationId: generation.id,
          userId: generation.userId,
          modelId: generation.modelId,
          level: 'info',
          message: `Generated synchronized ${brief.dialogueLines[0].language} dialogue audio (${voiceUsedLabel}, ${ttsResult.durationSeconds.toFixed(1)}s).`,
        });
      } catch (ttsErr) {
        this.store.appendLog({
          generationId: generation.id,
          userId: generation.userId,
          modelId: generation.modelId,
          level: 'warn',
          message: `Voice synthesis warning: ${ttsErr instanceof Error ? ttsErr.message : 'TTS unavailable'}.`,
        });
      }
    }

    let bgmWav: Buffer | undefined;
    if (allowAudio && (generation.includeBgm !== false || brief.hasSpokenDialogue) && brief.bgmMood !== 'none') {
      try {
        bgmWav = await synthesizeProceduralAudioBedWav(brief.bgmMood, generation.durationSeconds);
      } catch {
        bgmWav = undefined;
      }
    }

    let workingVideo = rawVideoBuffer;
    const lipSyncRes = await applyFreeLipSyncIfRequested({
      videoBuffer: workingVideo,
      speechWav: voiceWav,
      directorBrief: brief,
      enableLipSync: generation.enableLipSync !== false,
    });
    workingVideo = lipSyncRes.videoBuffer;

    if (voiceWav || bgmWav) {
      try {
        workingVideo = await muxAudioIntoVideoMp4({
          videoBuffer: workingVideo,
          voiceWav,
          bgmWav,
          targetDurationSeconds: generation.durationSeconds,
          voiceVolume: 1.05,
          bgmVolume: voiceWav ? 0.2 : 0.35,
        });
      } catch (muxErr) {
        this.store.appendLog({
          generationId: generation.id,
          userId: generation.userId,
          modelId: generation.modelId,
          level: 'warn',
          message: `Audio muxing fallback: ${muxErr instanceof Error ? muxErr.message : 'ffmpeg mux error'}.`,
        });
      }
    }

    const qc = await runGenerationQualityControl({
      videoBuffer: workingVideo,
      directorBrief: brief,
      lipSyncStatus: lipSyncRes.status,
      lipSyncDetail: lipSyncRes.detail,
    });

    this.store.attachGenerationProductionMeta(generation.id, {
      directorBrief: brief,
      qualityControl: qc,
      subtitleSrt,
      audioTrackId,
    });

    return workingVideo;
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
      this.store.markQueueProcessing(item.id, 0);

      const charProfile = generation.characterId
        ? this.store.getCharacter(generation.characterId)
        : undefined;
      const directorBrief = await analyzePromptForProduction({
        prompt: generation.prompt,
        style: generation.style,
        character: charProfile,
        dialogueLanguage: generation.dialogueLanguage,
        dialogueGender: generation.dialogueGender,
        dialogueScript: generation.dialogueScript,
      });
      this.store.attachGenerationProductionMeta(generation.id, { directorBrief });

      // Video-to-Video & AI Video Edit direct FFmpeg cinema/style/dialogue/audio transform pipeline
      const videoPayload = this.pendingVideos.get(generation.id);
      if (generation.mode === 'video-to-video') {
        if (!videoPayload) {
          throw new Error('Source video file is required for Video-to-Video processing.');
        }
        this.store.updateQueueProgress(item.id, 35, {
          generationStage: 'generating_video',
          progressIndeterminate: true,
        });
        let transformed = await applyVideoToVideoStyle({
          sourceVideoBuffer: videoPayload.videoBytes,
          style: generation.style,
          resolution: generation.resolution,
          targetDurationSeconds: generation.durationSeconds,
          editInstruction: generation.editInstruction,
          cameraMovement: generation.cameraMovement,
          seed: generation.seed,
        });
        this.store.updateQueueProgress(item.id, 75, {
          generationStage: generation.includeAudio !== false ? 'processing_audio' : 'final_rendering',
          progressIndeterminate: false,
        });
        transformed = await this.finalizeProductionPostProcessing(generation, transformed);

        this.store.updateQueueProgress(item.id, 92, {
          generationStage: 'final_rendering',
          progressIndeterminate: false,
        });
        const targetPath = path.resolve(VIDEOS_DIR, `${generation.id}.mp4`);
        if (!fs.existsSync(VIDEOS_DIR)) fs.mkdirSync(VIDEOS_DIR, { recursive: true });
        fs.writeFileSync(targetPath, transformed);
        const actualDurationSeconds = await probeVideoDurationSeconds(targetPath);

        this.store.completeGeneration(item.id, `/api/videos/${generation.id}/stream`, {
          actualModelId: generation.modelId,
          actualModelName: generation.modelName,
          actualProviderId: 'local-ffmpeg',
          actualDurationSeconds: actualDurationSeconds || generation.durationSeconds,
        });
        return true;
      }

      // Attach character portrait or extend-from-video last frame if no manual upload was supplied
      let imageInput = this.pendingImages.get(generation.id);
      if (!imageInput?.imageBytes && generation.extendFromGenerationId) {
        const extPath = path.resolve(VIDEOS_DIR, `${generation.extendFromGenerationId}.mp4`);
        if (extPath.startsWith(VIDEOS_DIR + path.sep) && fs.existsSync(extPath)) {
          const lastFrame = await extractLastFrame(fs.readFileSync(extPath));
          if (lastFrame) {
            imageInput = {
              ...(imageInput ?? {}),
              imageBytes: lastFrame,
              imageMimeType: 'image/jpeg',
            };
          }
        }
      }
      if (!imageInput?.imageBytes && charProfile?.portraitImageId) {
        const charImg = resolveCharacterPortraitBytes(charProfile.portraitImageId);
        if (charImg) {
          imageInput = { ...(imageInput ?? {}), ...charImg };
        }
      }
      if (!imageInput?.imageBytes && imageInput?.referenceImages && imageInput.referenceImages.length > 0) {
        imageInput = {
          ...imageInput,
          imageBytes: imageInput.referenceImages[0].imageBytes,
          imageMimeType: imageInput.referenceImages[0].imageMimeType,
        };
      }

      const modeForAdapters: GenerationMode =
        imageInput?.imageBytes && generation.mode === 'image-to-video'
          ? 'image-to-video'
          : 'text-to-video';

      const candidates: FallbackCandidate[] = [];
      for (const adapter of this.getFreeAdaptersForModel(generation.modelId, modeForAdapters)) {
        candidates.push({
          modelId: generation.modelId,
          modelName: generation.modelName,
          adapter,
          isFallbackModel: false,
        });
      }

      if (generation.autoFallback !== false) {
        for (const altModel of this.store.getFreeFallbackModelsForGeneration(generation)) {
          for (const adapter of this.getFreeAdaptersForModel(altModel.id, modeForAdapters)) {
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

      const charDescriptor = charProfile
        ? `${charProfile.name} (${charProfile.gender}, ${charProfile.ageGroup}, ${charProfile.facialFeatures}, ${charProfile.hairStyle}, wearing ${charProfile.outfit})`
        : undefined;

      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        const health = candidate.adapter.checkHealth(candidate.modelId, modeForAdapters);
        if (!health.isFree || health.requiresBilling) {
          continue;
        }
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

          const scenes: VideoSceneRecord[] = buildSceneStoryboard(
            directorBrief.lockedPrompt || generation.prompt,
            generation.style,
            generation.durationSeconds,
            nativeClipLimit,
            {
              cameraMovement: generation.cameraMovement,
              lightingPreset: generation.lightingPreset,
              characterDescriptor: charDescriptor,
            }
          ).map((s) => ({ ...s, status: 'pending' }));

          scenes[0].status = 'processing';
          scenes[0].modelId = candidate.modelId;
          scenes[0].providerId = candidate.adapter.providerId;
          this.store.updateGenerationScenes(generation.id, scenes, 0, 15, {
            generationStage: 'generating_video',
            progressIndeterminate: scenes.length === 1,
          });

          const effectiveFirstMode: GenerationMode =
            imageInput?.imageBytes && modelCfg?.supportsImageToVideo
              ? 'image-to-video'
              : modeForAdapters;

          const firstResult = await this.generateWithTransientBackoff(
            candidate,
            {
              generationId: generation.id,
              modelId: candidate.modelId,
              mode: effectiveFirstMode,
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
            scenes.length === 1 ? 72 : Math.round((1 / scenes.length) * 65),
            {
              generationStage: scenes.length === 1 ? 'processing_audio' : 'generating_video',
              progressIndeterminate: false,
            }
          );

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
                15 + Math.round((sIdx / scenes.length) * 55),
                { generationStage: 'generating_video', progressIndeterminate: false }
              );

              try {
                const canChainI2V = Boolean(modelCfg?.supportsImageToVideo);
                const useLastFrameAnchor =
                  sIdx === scenes.length - 1 && Boolean(imageInput?.lastFrameBytes);
                const refSlide =
                  imageInput?.referenceImages && imageInput.referenceImages.length > 1
                    ? imageInput.referenceImages[sIdx % imageInput.referenceImages.length]
                    : undefined;
                const continuationFrame = useLastFrameAnchor
                  ? imageInput!.lastFrameBytes
                  : refSlide
                  ? refSlide.imageBytes
                  : canChainI2V
                  ? await extractLastFrame(prevClip)
                  : undefined;

                const sceneMode: GenerationMode =
                  continuationFrame && canChainI2V ? 'image-to-video' : modeForAdapters;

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
                    imageMimeType: useLastFrameAnchor
                      ? imageInput?.lastFrameMimeType ?? 'image/jpeg'
                      : refSlide
                      ? refSlide.imageMimeType
                      : continuationFrame
                      ? 'image/jpeg'
                      : imageInput?.imageMimeType,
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
                  15 + Math.round(((sIdx + 1) / scenes.length) * 55),
                  { generationStage: 'generating_video', progressIndeterminate: false }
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
                this.store.updateGenerationScenes(generation.id, scenes, completedCount, 72, {
                  generationStage: 'final_rendering',
                  progressIndeterminate: false,
                });
                this.store.appendLog({
                  generationId: generation.id,
                  userId: generation.userId,
                  modelId: candidate.modelId,
                  level: 'warn',
                  message: `Clip continuation paused (${chainMsg}); assembling ${clips.length} generated AI clip(s) cleanly via FFmpeg.`,
                });
                break;
              }
            }

            this.store.updateQueueProgress(item.id, 78, {
              generationStage: 'final_rendering',
              progressIndeterminate: false,
            });
            finalBuffer = await stitchClipsToTargetDuration(clips, generation.durationSeconds);
          }

          this.store.updateQueueProgress(item.id, 84, {
            generationStage: generation.includeAudio !== false ? 'processing_audio' : 'final_rendering',
            progressIndeterminate: false,
          });
          finalBuffer = await this.finalizeProductionPostProcessing(generation, finalBuffer);

          this.store.updateQueueProgress(item.id, 94, {
            generationStage: 'final_rendering',
            progressIndeterminate: false,
          });
          const targetPath = path.resolve(VIDEOS_DIR, `${generation.id}.mp4`);
          if (!targetPath.startsWith(VIDEOS_DIR + path.sep)) {
            throw new Error('Invalid video storage path.');
          }
          if (!fs.existsSync(VIDEOS_DIR)) {
            fs.mkdirSync(VIDEOS_DIR, { recursive: true });
          }
          fs.writeFileSync(targetPath, finalBuffer);
          const actualDurationSeconds = await probeVideoDurationSeconds(targetPath);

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
            actualDurationSeconds: actualDurationSeconds || generation.durationSeconds,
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
      this.pendingVideos.delete(generation.id);
      this.isProcessing = false;
    }
    return true;
  }
}
