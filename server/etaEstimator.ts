import type {
  AiModelConfig,
  GenerationMode,
  VideoGenerationRecord,
  VideoQualityMode,
  VideoResolution,
} from '../src/types/studio';
import { clampDurationSeconds, estimateSceneCount } from '../src/utils/studioLogic';

export interface EtaEstimateInput {
  model: Pick<AiModelConfig, 'id' | 'nativeClipSeconds'>;
  mode: GenerationMode;
  resolution: VideoResolution;
  durationSeconds: number;
  qualityMode?: VideoQualityMode;
  hasAudio?: boolean;
  hasLipSync?: boolean;
  queueAheadCount?: number;
  historicalGenerations?: Pick<
    VideoGenerationRecord,
    'modelId' | 'mode' | 'resolution' | 'status' | 'processingTimeSeconds' | 'totalScenes' | 'durationSeconds'
  >[];
}

export interface EtaEstimateResult {
  estimatedGenerationSeconds: number;
  queueWaitSeconds: number;
  perClipSeconds: number;
  plannedClips: number;
  sampleCount: number;
  breakdown: string;
}

const BASELINE_CLIP_SECONDS_BY_MODEL: Record<string, number> = {
  'ltx-video': 24,
  'wan-2.1': 36,
  'cogvideox-5b': 32,
  'hunyuan-video': 40,
};

function resolutionMultiplier(resolution: VideoResolution): number {
  switch (resolution) {
    case '480p':
      return 0.8;
    case '1080p':
      return 1.45;
    case '720p':
    default:
      return 1.0;
  }
}

export function estimateGenerationProcessingSeconds(input: EtaEstimateInput): EtaEstimateResult {
  const safeDuration = clampDurationSeconds(input.durationSeconds);
  const nativeClip = input.model.nativeClipSeconds ?? 6;
  const plannedClips =
    input.mode === 'video-to-video' ? 1 : estimateSceneCount(safeDuration, nativeClip);

  // Use real historical timings for the same model/mode whenever available
  const matchingSamples = (input.historicalGenerations ?? []).filter(
    (g) =>
      g.status === 'completed' &&
      typeof g.processingTimeSeconds === 'number' &&
      g.processingTimeSeconds > 1 &&
      g.modelId === input.model.id &&
      g.mode === input.mode
  );

  let perClipSeconds: number;
  if (matchingSamples.length > 0) {
    const recent = matchingSamples.slice(0, 12);
    const avgPerClip =
      recent.reduce((sum, g) => {
        const scenes = Math.max(1, g.totalScenes ?? 1);
        return sum + (g.processingTimeSeconds as number) / scenes;
      }, 0) / recent.length;
    perClipSeconds = Math.max(6, Math.min(180, Math.round(avgPerClip)));
  } else {
    const baseClip =
      input.mode === 'video-to-video'
        ? Math.max(8, Math.min(45, Math.round(safeDuration * 0.6)))
        : BASELINE_CLIP_SECONDS_BY_MODEL[input.model.id] ?? 32;
    const modeFactor = input.mode === 'image-to-video' ? 1.15 : 1.0;
    const qualityFactor = input.qualityMode === 'fast' ? 0.82 : 1.0;
    perClipSeconds = Math.max(
      8,
      Math.round(baseClip * modeFactor * resolutionMultiplier(input.resolution) * qualityFactor)
    );
  }

  const stitchSeconds = plannedClips > 1 ? Math.round(6 + safeDuration * 0.08) : 4;
  const audioSeconds = input.hasAudio ? (input.hasLipSync ? 14 : 6) : 0;
  const queueAhead = Math.max(0, Math.floor(input.queueAheadCount ?? 0));
  const queueWaitSeconds = queueAhead * 28;

  const estimatedGenerationSeconds = Math.max(
    6,
    plannedClips * perClipSeconds + stitchSeconds + audioSeconds + queueWaitSeconds
  );

  return {
    estimatedGenerationSeconds,
    queueWaitSeconds,
    perClipSeconds,
    plannedClips,
    sampleCount: matchingSamples.length,
    breakdown:
      matchingSamples.length > 0
        ? `Calibrated from ${matchingSamples.length} prior ${input.model.id} run(s), ${plannedClips} clip(s) at ${input.resolution}`
        : `Deterministic estimate for ${plannedClips} ${input.resolution} clip(s)${
            queueAhead > 0 ? ` + ${queueAhead} queued ahead` : ''
          }`,
  };
}

export function recalculateRemainingSeconds(params: {
  initialEstimateSeconds: number;
  elapsedSeconds: number;
  progressPercent: number;
  stage?: string;
}): number {
  if (params.stage === 'completed' || params.stage === 'failed') return 0;
  const initial = Math.max(5, Math.round(params.initialEstimateSeconds || 30));
  const elapsed = Math.max(0, Math.round(params.elapsedSeconds || 0));

  if (params.progressPercent >= 25 && elapsed >= 4) {
    const projectedTotal = Math.round((elapsed * 100) / Math.min(98, params.progressPercent));
    const blendedTotal = Math.round(initial * 0.35 + projectedTotal * 0.65);
    return Math.max(3, blendedTotal - elapsed);
  }

  if (elapsed < initial) {
    return Math.max(2, initial - elapsed);
  }

  // Smoothly extend remaining time when upstream free GPU takes longer than initial estimate
  const overrun = elapsed - initial;
  const extraBuffer = Math.max(15, Math.ceil(initial * 0.35) - (overrun % Math.max(10, Math.ceil(initial * 0.25))));
  return extraBuffer;
}
