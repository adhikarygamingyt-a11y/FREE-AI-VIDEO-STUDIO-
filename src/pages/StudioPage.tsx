import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Film,
  ImagePlus,
  Loader2,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type {
  AppRoute,
  AspectRatio,
  CinematicStyleId,
  GenerationMode,
  VideoGenerationRecord,
  VideoResolution,
} from '../types/studio';
import {
  ASPECT_RATIO_OPTIONS,
  calculateGenerationCreditCost,
  combineMinutesAndSeconds,
  DURATION_PRESETS_SECONDS,
  estimateSceneCount,
  formatDurationLabel,
  formatModelStatusLabel,
  formatRetryAfterLabel,
  getAvailableAspectRatiosForModel,
  getAvailableResolutionsForModel,
  getSupportedDurationsForModel,
  isModelSelectableForGeneration,
  isModelSupportingMode,
  LONG_DURATION_PRESETS_SECONDS,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_MINUTES,
  MAX_VIDEO_TAIL_SECONDS,
  OWNER_STATUS_BADGE,
  SHORT_DURATION_PRESETS_SECONDS,
  splitMinutesAndSeconds,
  VIDEO_STYLES,
} from '../utils/studioLogic';

interface StudioPageProps {
  initialMode: GenerationMode;
  initialStyle?: CinematicStyleId;
  onNavigate: (route: AppRoute) => void;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

export function StudioPage({ initialMode, initialStyle, onNavigate }: StudioPageProps) {
  const {
    firebaseUser,
    isAdmin,
    isOwner,
    credits,
    catalog,
    generations,
    queue,
    getIdToken,
    openAuthModal,
    refreshDashboard,
    showToast,
  } = useAuth();
  const hasUnlimitedAccess = isOwner || isAdmin;

  const [mode, setMode] = useState<GenerationMode>(initialMode);
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState<CinematicStyleId>(initialStyle ?? 'realistic-cinematic');
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [resolution, setResolution] = useState<VideoResolution>('720p');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [durationSeconds, setDurationSeconds] = useState<number>(5);
  const [autoFallback, setAutoFallback] = useState<boolean>(true);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeGenerationId, setActiveGenerationId] = useState<string | null>(null);
  const [videoLoadError, setVideoLoadError] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setVideoLoadError(false);
  }, [activeGenerationId]);

  const compatibleModels = useMemo(
    () => catalog.models.filter((m) => isModelSupportingMode(m, mode)),
    [catalog.models, mode]
  );

  // Pick best default FREE model when mode or catalog changes (never default to billing-required models)
  useEffect(() => {
    if (compatibleModels.length === 0) return;
    const current = compatibleModels.find((m) => m.id === selectedModelId);
    if (!current || current.requiresBilling) {
      const firstAvailable = compatibleModels.find(
        (m) => !m.requiresBilling && isModelSelectableForGeneration(m.status)
      );
      const firstFree = compatibleModels.find((m) => !m.requiresBilling && m.isFree);
      setSelectedModelId((firstAvailable ?? firstFree ?? compatibleModels[0]).id);
    }
  }, [compatibleModels, selectedModelId]);

  const selectedModel = useMemo(
    () => compatibleModels.find((m) => m.id === selectedModelId) ?? compatibleModels[0],
    [compatibleModels, selectedModelId]
  );

  const supportedResolutions = useMemo(
    () => getAvailableResolutionsForModel(selectedModel),
    [selectedModel]
  );
  const supportedAspectRatios = useMemo(
    () => getAvailableAspectRatiosForModel(selectedModel),
    [selectedModel]
  );
  const supportedDurations = useMemo(
    () => getSupportedDurationsForModel(selectedModel),
    [selectedModel]
  );

  const adminDurationCeiling = hasUnlimitedAccess
    ? MAX_VIDEO_DURATION_SECONDS
    : catalog.settings.maxLongVideoDurationSeconds ??
      catalog.settings.maxVideoDurationSeconds ??
      MAX_VIDEO_DURATION_SECONDS;

  const effectiveDurationCeiling = Math.min(
    MAX_VIDEO_DURATION_SECONDS,
    selectedModel?.maxDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS,
    adminDurationCeiling
  );

  const enabledPresetSet = useMemo(() => {
    const list = catalog.settings.enabledDurationPresets;
    return new Set(list && list.length > 0 ? list : [...DURATION_PRESETS_SECONDS]);
  }, [catalog.settings.enabledDurationPresets]);

  const presetDurations = useMemo(() => {
    const base =
      supportedDurations.length > 0
        ? supportedDurations
        : DURATION_PRESETS_SECONDS.filter((s) => s <= effectiveDurationCeiling);
    return Array.from(new Set(base))
      .filter((s) => s <= effectiveDurationCeiling && (hasUnlimitedAccess || enabledPresetSet.has(s)))
      .sort((a, b) => a - b);
  }, [effectiveDurationCeiling, enabledPresetSet, hasUnlimitedAccess, supportedDurations]);

  // Keep selected resolution, aspect ratio, and duration bounds synced to genuinely supported values
  useEffect(() => {
    if (supportedResolutions.length > 0 && !supportedResolutions.includes(resolution)) {
      setResolution(supportedResolutions[0]);
    }
    if (supportedAspectRatios.length > 0 && !supportedAspectRatios.includes(aspectRatio)) {
      setAspectRatio(supportedAspectRatios[0]);
    }
    if (selectedModel) {
      if (durationSeconds < 1 || durationSeconds > effectiveDurationCeiling) {
        setDurationSeconds(Math.min(5, effectiveDurationCeiling));
      }
    }
  }, [supportedResolutions, supportedAspectRatios, selectedModel, resolution, aspectRatio, durationSeconds, effectiveDurationCeiling]);

  const { minutes: durationMinutes, seconds: durationTailSeconds } = useMemo(
    () => splitMinutesAndSeconds(durationSeconds),
    [durationSeconds]
  );

  const plannedSceneCount = useMemo(
    () => estimateSceneCount(durationSeconds, selectedModel?.nativeClipSeconds ?? 6),
    [durationSeconds, selectedModel?.nativeClipSeconds]
  );

  const alternativeOperationalModels = useMemo(
    () =>
      compatibleModels.filter(
        (m) =>
          m.id !== selectedModel?.id &&
          m.isFree &&
          !m.requiresBilling &&
          isModelSelectableForGeneration(m.status)
      ),
    [compatibleModels, selectedModel]
  );

  const estimatedCost = calculateGenerationCreditCost(resolution, catalog.settings, {
    isOwnerOrAdmin: hasUnlimitedAccess,
    durationSeconds,
    modelId: selectedModel?.id,
  });

  const activeGeneration: VideoGenerationRecord | undefined = useMemo(() => {
    if (activeGenerationId) {
      return generations.find((g) => g.id === activeGenerationId);
    }
    return generations[0];
  }, [activeGenerationId, generations]);

  const handleFileSelected = (file: File | undefined) => {
    setErrorMsg(null);
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setErrorMsg('Unsupported file format. Please upload a JPG, JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg('Image exceeds the 10 MB upload limit.');
      return;
    }
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const clearImage = () => {
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImageFile(null);
    setImagePreviewUrl(null);
  };

  const submitGenerationRequest = async () => {
    setErrorMsg(null);

    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }

    if (prompt.trim().length < 5) {
      setErrorMsg('Please enter a detailed scene or motion description (at least 5 characters).');
      return;
    }

    if (mode === 'image-to-video' && !imageFile) {
      setErrorMsg('Please upload a JPG, JPEG, PNG, or WebP image to animate.');
      return;
    }

    if (!selectedModel) {
      setErrorMsg('No AI model selected.');
      return;
    }

    if (selectedModel.requiresBilling) {
      setErrorMsg(
        `${selectedModel.name} is permanently disabled because it requires a billing-enabled API key. Select a free open-source model.`
      );
      return;
    }

    const canAttemptWithFallback =
      autoFallback &&
      (alternativeOperationalModels.length > 0 ||
        selectedModel.status === 'busy' ||
        selectedModel.status === 'quota_exhausted');

    if (!isModelSelectableForGeneration(selectedModel.status) && !canAttemptWithFallback) {
      setErrorMsg(
        `${selectedModel.name} is currently ${formatModelStatusLabel(selectedModel.status)}. ${selectedModel.limitationsNote}`
      );
      return;
    }

    setSubmitting(true);
    try {
      const token = await getIdToken();
      let res: Response;

      if (mode === 'text-to-video') {
        res = await fetch('/api/generations/text-to-video', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            prompt,
            style,
            modelId: selectedModel.id,
            resolution,
            aspectRatio,
            durationSeconds,
            autoFallback,
          }),
        });
      } else {
        const form = new FormData();
        form.append('image', imageFile!);
        form.append('prompt', prompt);
        form.append('style', style);
        form.append('modelId', selectedModel.id);
        form.append('resolution', resolution);
        form.append('aspectRatio', aspectRatio);
        form.append('durationSeconds', String(durationSeconds));
        form.append('autoFallback', String(autoFallback));

        res = await fetch('/api/generations/image-to-video', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: form,
        });
      }

      const rawText = await res.text();
      let data: { error?: string; generation?: VideoGenerationRecord } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = {};
        }
      }
      if (!res.ok || !data.generation) {
        setErrorMsg(
          data.error ||
            (res.status === 401
              ? 'Your session expired. Please sign in again.'
              : `Unable to submit generation request (HTTP ${res.status}).`)
        );
        return;
      }

      setActiveGenerationId(data.generation.id);
      setVideoLoadError(false);
      showToast(
        hasUnlimitedAccess
          ? `Video generation queued with ${isOwner ? OWNER_STATUS_BADGE : 'Admin Unlimited Access'} (0 credits).`
          : 'Video generation queued! Credits reserved safely until MP4 succeeds.',
        'success'
      );
      await refreshDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error submitting generation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitGenerationRequest();
  };

  const handleRetryFailedGeneration = async () => {
    if (activeGeneration) {
      setPrompt(activeGeneration.prompt);
      setStyle(activeGeneration.style);
      setResolution(activeGeneration.resolution);
      setAspectRatio(activeGeneration.aspectRatio);
      setDurationSeconds(activeGeneration.durationSeconds);
    }
    await submitGenerationRequest();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            AI Video Studio
          </h1>
          <p className="text-sm text-zinc-400">
            Configure cinematic style, native model resolution, and aspect ratio for queued
            generation.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {firebaseUser && (
            <div className="text-xs text-zinc-400 tabular-nums hidden sm:block">
              {isOwner ? (
                <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300 font-mono font-semibold">
                  {OWNER_STATUS_BADGE}
                </span>
              ) : isAdmin ? (
                <span className="text-amber-400 font-semibold">
                  Admin · Unlimited Access (0 credits)
                </span>
              ) : credits ? (
                <>
                  Balance: <span className="text-white font-semibold">{credits.balance} cr</span> ·{' '}
                  Daily Left:{' '}
                  <span className="text-white font-semibold">{credits.dailyRemaining}</span>
                </>
              ) : null}
            </div>
          )}
          <div className="inline-flex p-1 rounded-lg bg-[#12141A] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('text-to-video');
                onNavigate('studio');
              }}
              className={`px-3.5 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                mode === 'text-to-video'
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Text-to-Video</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('image-to-video');
                onNavigate('image-to-video');
              }}
              className={`px-3.5 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                mode === 'image-to-video'
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Image-to-Video</span>
            </button>
          </div>
        </div>
      </div>

      {catalog.settings.maintenanceMode && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
          <div>
            <p className="font-semibold">Scheduled Maintenance Mode Active</p>
            <p className="text-xs text-amber-200/80 mt-0.5">
              New video generations are temporarily paused by an administrator. Existing videos remain
              available for preview and download.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Generator Controls */}
        <form onSubmit={handleSubmit} className="lg:col-span-6 space-y-6" noValidate>
          {mode === 'image-to-video' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-zinc-200">
                Reference Frame (JPG, JPEG, PNG, WebP · Max 10 MB)
              </label>
              {imagePreviewUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#12141A]">
                  <img
                    src={imagePreviewUrl}
                    alt="Uploaded frame preview"
                    className="w-full max-h-60 object-contain bg-black"
                  />
                  <button
                    type="button"
                    onClick={clearImage}
                    aria-label="Remove uploaded image"
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-white hover:bg-black"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 bg-[#12141A] p-8 cursor-pointer hover:border-amber-500/60 transition-colors text-center">
                  <Upload className="w-6 h-6 text-amber-400" />
                  <span className="text-sm font-medium text-white">
                    Click to upload source image
                  </span>
                  <span className="text-xs text-zinc-400">
                    JPG, JPEG, PNG, or WebP up to 10 MB
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    onChange={(e) => handleFileSelected(e.target.files?.[0])}
                    className="sr-only"
                  />
                </label>
              )}
            </div>
          )}

          {/* Prompt */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="studio-prompt" className="text-xs font-semibold text-zinc-200">
                {mode === 'image-to-video' ? 'Motion & Camera Description' : 'Scene Prompt'}
              </label>
              <span className="text-xs text-zinc-500 tabular-nums">{prompt.length} / 2000</span>
            </div>
            <textarea
              id="studio-prompt"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                mode === 'image-to-video'
                  ? 'Describe natural subject movement, wind in fabric, facial expression, and camera dolly motion...'
                  : 'Describe subject, facial details, natural body movement, environment, lighting, and camera movement...'
              }
              className="w-full rounded-xl bg-[#12141A] border border-white/10 p-3.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Cinematic Style Selector */}
          <div className="space-y-2">
            <label htmlFor="studio-style" className="block text-xs font-semibold text-zinc-200">
              Cinematic Visual Style
            </label>
            <select
              id="studio-style"
              value={style}
              onChange={(e) => setStyle(e.target.value as CinematicStyleId)}
              className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
            >
              {VIDEO_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} — {s.description}
                </option>
              ))}
            </select>
          </div>

          {/* AI Model Selector */}
          <div className="space-y-2">
            <label htmlFor="studio-model" className="block text-xs font-semibold text-zinc-200">
              AI Video Model
            </label>
            <select
              id="studio-model"
              value={selectedModel?.id ?? ''}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
            >
              {compatibleModels.map((m) => (
                <option key={m.id} value={m.id} disabled={m.requiresBilling}>
                  {m.name} ({m.maxResolution} max) — {formatModelStatusLabel(m.status)}
                </option>
              ))}
            </select>

            {selectedModel && (
              <div className="rounded-lg border border-white/10 bg-[#12141A] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-zinc-200">
                    {selectedModel.family} ·{' '}
                    <span className="text-zinc-400 font-normal">
                      {selectedModel.isFree ? '100% Free Open-Source' : 'Billing Required'}
                    </span>
                  </span>
                  <span
                    className={
                      isModelSelectableForGeneration(selectedModel.status)
                        ? 'text-emerald-400 font-medium'
                        : selectedModel.requiresBilling ||
                          selectedModel.status === 'offline' ||
                          selectedModel.status === 'provider_offline'
                        ? 'text-red-400 font-medium'
                        : 'text-amber-400 font-medium'
                    }
                  >
                    {formatModelStatusLabel(selectedModel.status)}
                    {formatRetryAfterLabel(selectedModel.retryAfterSeconds)
                      ? ` (${formatRetryAfterLabel(selectedModel.retryAfterSeconds)})`
                      : ''}
                  </span>
                </div>
                <p className="text-zinc-400">{selectedModel.defaultQualityNotes}</p>
                <p className="text-zinc-500">{selectedModel.limitationsNote}</p>
                {!isModelSelectableForGeneration(selectedModel.status) &&
                  alternativeOperationalModels.length > 0 && (
                    <p className="text-amber-300 pt-1">
                      Free alternative ready:{' '}
                      <button
                        type="button"
                        onClick={() => setSelectedModelId(alternativeOperationalModels[0].id)}
                        className="underline font-semibold"
                      >
                        Switch to {alternativeOperationalModels[0].name}
                      </button>
                    </p>
                  )}
              </div>
            )}

            <label className="flex items-center gap-2.5 pt-1 cursor-pointer text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={autoFallback}
                onChange={(e) => setAutoFallback(e.target.checked)}
                className="w-3.5 h-3.5 accent-amber-500"
              />
              <span>
                Auto-fallback to another free open-source model if upstream quota is busy
              </span>
            </label>
          </div>

          {/* Native Resolution & Aspect Ratio */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="space-y-2 sm:col-span-6">
              <label className="block text-xs font-semibold text-zinc-200">
                Native Resolution
              </label>
              <div className="flex gap-2">
                {supportedResolutions.map((resOpt) => (
                  <button
                    key={resOpt}
                    type="button"
                    onClick={() => setResolution(resOpt)}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 transition-colors ${
                      resolution === resOpt
                        ? 'bg-amber-500 text-zinc-950 border-amber-500 font-semibold'
                        : 'bg-[#12141A] border-white/10 text-zinc-300 hover:border-white/25'
                    }`}
                  >
                    {resOpt === '1080p' ? '1080p FHD' : '720p HD'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 sm:col-span-6">
              <label htmlFor="studio-aspect" className="block text-xs font-semibold text-zinc-200">
                Aspect Ratio
              </label>
              <select
                id="studio-aspect"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
              >
                {ASPECT_RATIO_OPTIONS.filter((opt) =>
                  supportedAspectRatios.includes(opt.value)
                ).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.platformHint})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Flexible Duration Control (up to 20m 50s / 1,250s) */}
          <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="studio-duration" className="text-xs font-semibold text-zinc-200">
                Video Duration (1s up to 20m 50s)
              </label>
              <span
                data-testid="selected-duration-label"
                className="text-xs font-mono font-semibold text-amber-400 tabular-nums"
              >
                {formatDurationLabel(durationSeconds)} ({durationSeconds}s)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6 space-y-1">
                <span className="block text-[11px] text-zinc-400">Quick Preset</span>
                <select
                  id="studio-duration"
                  value={presetDurations.includes(durationSeconds) ? String(durationSeconds) : 'custom'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== 'custom') {
                      setDurationSeconds(Number(val));
                    }
                  }}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white tabular-nums focus:outline-none focus:border-amber-500"
                >
                  {presetDurations.map((sec) => (
                    <option key={sec} value={String(sec)}>
                      {formatDurationLabel(sec)}
                      {sec === 50
                        ? ' (Single-Clip Max)'
                        : sec === MAX_VIDEO_DURATION_SECONDS
                        ? ' (Platform Max)'
                        : ''}
                    </option>
                  ))}
                  {!presetDurations.includes(durationSeconds) && (
                    <option value="custom">Custom ({formatDurationLabel(durationSeconds)})</option>
                  )}
                </select>
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="studio-duration-minutes" className="block text-[11px] text-zinc-400">
                  Minutes (0–{MAX_VIDEO_MINUTES})
                </label>
                <input
                  id="studio-duration-minutes"
                  aria-label="Duration minutes"
                  type="number"
                  min={0}
                  max={MAX_VIDEO_MINUTES}
                  value={durationMinutes}
                  onChange={(e) => {
                    const nextMin = Number(e.target.value);
                    const ceiling = Math.min(
                      MAX_VIDEO_DURATION_SECONDS,
                      selectedModel?.maxDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS
                    );
                    const combined = combineMinutesAndSeconds(nextMin, durationTailSeconds);
                    setDurationSeconds(Math.min(ceiling, combined));
                  }}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="studio-duration-seconds" className="block text-[11px] text-zinc-400">
                  Seconds (0–{durationMinutes >= MAX_VIDEO_MINUTES ? MAX_VIDEO_TAIL_SECONDS : 59})
                </label>
                <input
                  id="studio-duration-seconds"
                  aria-label="Duration seconds"
                  type="number"
                  min={0}
                  max={durationMinutes >= MAX_VIDEO_MINUTES ? MAX_VIDEO_TAIL_SECONDS : 59}
                  value={durationTailSeconds}
                  onChange={(e) => {
                    const nextSec = Number(e.target.value);
                    const ceiling = Math.min(
                      MAX_VIDEO_DURATION_SECONDS,
                      selectedModel?.maxDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS
                    );
                    const combined = combineMinutesAndSeconds(durationMinutes, nextSec);
                    setDurationSeconds(Math.min(ceiling, combined));
                  }}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white tabular-nums focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Native single-pass AI clip: {selectedModel?.nativeClipSeconds ?? 6}s ·{' '}
              {durationSeconds <= 50
                ? 'Rendered as short-form clip (up to 50s).'
                : `Extended automatically to ${formatDurationLabel(durationSeconds)} via ${plannedSceneCount}-scene FFmpeg crossfade pipeline (up to 20m 50s).`}
            </p>

            {/* Short & Long Preset Buttons */}
            <div className="space-y-2 pt-1 border-t border-white/5">
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1">
                  Short Video Presets (1s–60s)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SHORT_DURATION_PRESETS_SECONDS.filter(
                    (s) => s <= effectiveDurationCeiling && (hasUnlimitedAccess || enabledPresetSet.has(s))
                  ).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setDurationSeconds(sec)}
                      className={`px-2.5 py-1 rounded text-[11px] font-mono tabular-nums border transition-colors ${
                        durationSeconds === sec
                          ? 'bg-amber-500 text-zinc-950 border-amber-500 font-semibold'
                          : 'bg-[#090A0D] border-white/10 text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      {formatDurationLabel(sec)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[10px] uppercase tracking-wider text-zinc-500 mb-1">
                  Long Video Presets (2m–20m 50s · Multi-Scene Pipeline)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[...LONG_DURATION_PRESETS_SECONDS, MAX_VIDEO_DURATION_SECONDS]
                    .filter(
                      (s) =>
                        s <= effectiveDurationCeiling && (hasUnlimitedAccess || enabledPresetSet.has(s))
                    )
                    .map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setDurationSeconds(sec)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono tabular-nums border transition-colors ${
                          durationSeconds === sec
                            ? 'bg-amber-500 text-zinc-950 border-amber-500 font-semibold'
                            : 'bg-[#090A0D] border-white/10 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        {formatDurationLabel(sec)}
                      </button>
                    ))}
                </div>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-white/10">
            <div className="text-xs text-zinc-400">
              {hasUnlimitedAccess ? (
                <span>
                  <span className="text-amber-400 font-semibold">
                    {isOwner ? OWNER_STATUS_BADGE : 'Admin Unlimited Access'}
                  </span>{' '}
                  · 0 credits required
                </span>
              ) : (
                <>
                  Cost:{' '}
                  <span className="text-white font-semibold tabular-nums">
                    {estimatedCost} credits
                  </span>{' '}
                  · Charged only after real MP4 output
                </>
              )}
            </div>
            <button
              type="submit"
              disabled={submitting || (catalog.settings.maintenanceMode && !hasUnlimitedAccess)}
              className="px-6 py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Queuing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{firebaseUser ? 'Generate Video' : 'Sign In to Generate'}</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Right: Video Preview Player & Queue Status */}
        <div className="lg:col-span-6 space-y-6">
          <div className="rounded-2xl border border-white/10 bg-[#12141A] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Studio Output Monitor</h2>
              {activeGeneration && (
                <span className="text-xs font-mono text-zinc-400">
                  {activeGeneration.modelName} · {activeGeneration.resolution} ·{' '}
                  {activeGeneration.aspectRatio} ·{' '}
                  {formatDurationLabel(activeGeneration.durationSeconds)}
                </span>
              )}
            </div>

            <div className="aspect-video bg-[#07080B] flex items-center justify-center p-6">
              {activeGeneration?.status === 'completed' && activeGeneration.videoUrl && !videoLoadError ? (
                <video
                  key={activeGeneration.id}
                  src={activeGeneration.videoUrl}
                  controls
                  playsInline
                  onError={() => setVideoLoadError(true)}
                  className="w-full h-full object-contain rounded-lg"
                />
              ) : activeGeneration?.status === 'completed' && videoLoadError ? (
                <div className="text-center space-y-2 max-w-sm">
                  <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm font-semibold text-white">Video Stream Unavailable</p>
                  <p className="text-xs text-zinc-400">
                    The video file could not be loaded in this browser view. Try Download MP4 below or re-generate.
                  </p>
                </div>
              ) : activeGeneration &&
                (activeGeneration.status === 'queued' ||
                  activeGeneration.status === 'processing') ? (
                <div className="text-center space-y-3 max-w-sm">
                  <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
                  <p className="text-sm font-semibold text-white">
                    {activeGeneration.status === 'queued'
                      ? 'Queued for AI Provider'
                      : 'Generating Cinematic Frames...'}
                  </p>
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-amber-500 transition-all"
                      style={{ width: `${activeGeneration.progressPercent}%` }}
                    />
                  </div>
                  <p className="text-xs text-zinc-400">
                    Your video will appear here automatically when the provider returns the MP4
                    stream.
                  </p>
                </div>
              ) : activeGeneration?.status === 'failed' ? (
                <div className="text-center space-y-2.5 max-w-md">
                  <AlertTriangle className="w-8 h-8 text-red-400 mx-auto" />
                  <p className="text-sm font-semibold text-white">Generation Failed</p>
                  <p className="text-xs text-red-200/80">{activeGeneration.errorMessage}</p>
                  {activeGeneration.creditsRefunded && (
                    <p className="text-xs text-emerald-400 font-medium">
                      {activeGeneration.creditCost} reserved credits were restored to your balance.
                    </p>
                  )}
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleRetryFailedGeneration}
                      className="px-4 py-2 rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-300 text-xs font-semibold hover:bg-amber-500/25 inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Free Providers</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-center space-y-2 max-w-sm">
                  <Film className="w-8 h-8 text-zinc-600 mx-auto" />
                  <p className="text-sm font-medium text-zinc-300">No active render selected</p>
                  <p className="text-xs text-zinc-500">
                    Select a configured AI model, choose your cinematic style, and submit a prompt
                    to begin.
                  </p>
                </div>
              )}
            </div>

            {activeGeneration?.status === 'completed' && activeGeneration.videoUrl && (
              <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs text-zinc-400 truncate">{activeGeneration.prompt}</p>
                  {activeGeneration.fallbackUsed && (
                    <p className="text-[11px] text-amber-300 mt-0.5">
                      Free fallback active: rendered with {activeGeneration.modelName}
                    </p>
                  )}
                </div>
                <a
                  href={activeGeneration.videoUrl.replace('/stream', '/download')}
                  download
                  onClick={() => setTimeout(() => void refreshDashboard(), 1200)}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download MP4</span>
                </a>
              </div>
            )}
          </div>

          {/* Multi-Scene Progress Breakdown */}
          {activeGeneration && (activeGeneration.totalScenes ?? 0) > 1 && (
            <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">
                  Scene-by-Scene Storyboard Progress
                </h3>
                <span className="text-xs font-mono text-amber-400 tabular-nums">
                  {activeGeneration.completedScenes ?? 0} / {activeGeneration.totalScenes} completed
                  {' · '}
                  {Math.max(
                    0,
                    (activeGeneration.totalScenes ?? 0) - (activeGeneration.completedScenes ?? 0)
                  )}{' '}
                  remaining
                </span>
              </div>
              {typeof activeGeneration.estimatedGenerationSeconds === 'number' && (
                <p className="text-[11px] text-zinc-400">
                  Target Output: {formatDurationLabel(activeGeneration.durationSeconds)} · Est.
                  Render Window: ~{activeGeneration.estimatedGenerationSeconds}s
                </p>
              )}
              {activeGeneration.scenes && activeGeneration.scenes.length > 0 && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {activeGeneration.scenes.map((scene) => (
                    <div
                      key={scene.sceneIndex}
                      className="p-2.5 rounded-lg bg-[#090A0D] border border-white/5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-zinc-200 truncate">{scene.title}</p>
                        <p className="text-[11px] text-zinc-500 truncate">{scene.prompt}</p>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 capitalize ${
                          scene.status === 'completed'
                            ? 'text-emerald-400'
                            : scene.status === 'processing'
                            ? 'text-amber-400'
                            : scene.status === 'failed'
                            ? 'text-red-400'
                            : 'text-zinc-500'
                        }`}
                      >
                        {scene.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Active Queue Snapshot */}
          <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Active Queue</h3>
              <button
                type="button"
                onClick={() => onNavigate('creations')}
                className="text-xs text-amber-400 hover:text-amber-300"
              >
                Open My Creations →
              </button>
            </div>
            {queue.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Your generation queue is currently empty.
              </p>
            ) : (
              <div className="space-y-2">
                {queue.map((q) => (
                  <div
                    key={q.id}
                    className="p-3 rounded-lg bg-[#090A0D] border border-white/5 flex items-center justify-between text-xs"
                  >
                    <span className="text-zinc-200 font-medium">{q.modelId}</span>
                    <span className="text-amber-400 font-mono">
                      {q.status} · #{q.position}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
