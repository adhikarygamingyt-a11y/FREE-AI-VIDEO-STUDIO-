import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Download,
  Film,
  Loader2,
  Plus,
  Scissors,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type {
  VideoEditorExportRequest,
  VideoGenerationRecord,
  VideoResolution,
} from '../types/studio';
import { formatDurationLabel, OWNER_STATUS_BADGE } from '../utils/studioLogic';

interface EditorTimelineClip {
  id: string;
  label: string;
  sourceType: 'generation' | 'upload';
  generationId?: string;
  file?: File;
  previewUrl: string;
  trimStartSec: number;
  trimEndSec: number;
  speed: number;
}

interface VideoEditorPageProps {
  initialGenId?: string;
}

export function VideoEditorPage({ initialGenId }: VideoEditorPageProps) {
  const {
    firebaseUser,
    isOwner,
    generations,
    audioTracks,
    getIdToken,
    openAuthModal,
    refreshDashboard,
    showToast,
  } = useAuth();

  const completedVideos = generations.filter((g) => g.status === 'completed' && g.videoUrl);
  const voiceTracks = audioTracks.filter((a) => a.kind === 'tts' || a.kind === 'dialogue-mix');
  const bgmTracks = audioTracks.filter((a) => a.kind === 'bgm-sfx');

  const [title, setTitle] = useState('Studio Edited Cut');
  const [clips, setClips] = useState<EditorTimelineClip[]>([]);
  const [selectedClipIndex, setSelectedClipIndex] = useState<number>(0);
  const [transition, setTransition] = useState<VideoEditorExportRequest['transition']>('fade');
  const [resolution, setResolution] = useState<VideoResolution>('720p');
  const [voiceAudioId, setVoiceAudioId] = useState<string>('');
  const [voiceVolume, setVoiceVolume] = useState<number>(1.0);
  const [bgmAudioId, setBgmAudioId] = useState<string>('');
  const [bgmVolume, setBgmVolume] = useState<number>(0.25);
  const [overlayText, setOverlayText] = useState<string>('');
  const [subtitleText, setSubtitleText] = useState<string>('');

  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exportedVideo, setExportedVideo] = useState<VideoGenerationRecord | null>(null);

  useEffect(() => {
    if (!initialGenId) return;
    const match = completedVideos.find((g) => g.id === initialGenId);
    if (match && !clips.some((c) => c.generationId === match.id)) {
      setClips((prev) => [
        ...prev,
        {
          id: `clip_${match.id}_${Date.now()}`,
          label: `${match.modelName} (${formatDurationLabel(match.durationSeconds)})`,
          sourceType: 'generation',
          generationId: match.id,
          previewUrl: match.videoUrl!,
          trimStartSec: 0,
          trimEndSec: 0,
          speed: 1,
        },
      ]);
    }
  }, [initialGenId, completedVideos]);

  const addGeneratedClip = (gen: VideoGenerationRecord) => {
    if (!gen.videoUrl) return;
    setClips((prev) => [
      ...prev,
      {
        id: `clip_${gen.id}_${Date.now()}`,
        label: `${gen.prompt.slice(0, 32)} (${formatDurationLabel(gen.durationSeconds)})`,
        sourceType: 'generation',
        generationId: gen.id,
        previewUrl: gen.videoUrl!,
        trimStartSec: 0,
        trimEndSec: 0,
        speed: 1,
      },
    ]);
  };

  const handleUploadLocalClip = (file: File | undefined) => {
    if (!file) return;
    const previewUrl = URL.createObjectURL(file);
    setClips((prev) => [
      ...prev,
      {
        id: `upload_${Date.now()}`,
        label: file.name,
        sourceType: 'upload',
        file,
        previewUrl,
        trimStartSec: 0,
        trimEndSec: 0,
        speed: 1,
      },
    ]);
  };

  const moveClip = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= clips.length) return;
    const copy = [...clips];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    setClips(copy);
    setSelectedClipIndex(nextIdx);
  };

  const updateClip = (idx: number, patch: Partial<EditorTimelineClip>) => {
    setClips((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const removeClip = (idx: number) => {
    const target = clips[idx];
    if (target?.sourceType === 'upload') URL.revokeObjectURL(target.previewUrl);
    setClips((prev) => prev.filter((_, i) => i !== idx));
    setSelectedClipIndex(0);
  };

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }
    if (clips.length === 0) {
      setErrorMsg('Add at least one video clip to your timeline before exporting.');
      return;
    }

    setExporting(true);
    try {
      const token = await getIdToken();
      const project: VideoEditorExportRequest = {
        title: title.trim() || 'Edited Project',
        clips: clips.map((c) => ({
          sourceType: c.sourceType,
          generationId: c.generationId,
          trimStartSec: c.trimStartSec > 0 ? c.trimStartSec : undefined,
          trimEndSec: c.trimEndSec > 0 ? c.trimEndSec : undefined,
          speed: c.speed,
        })),
        transition,
        resolution,
        voiceAudioId: voiceAudioId || undefined,
        voiceVolume,
        bgmAudioId: bgmAudioId || undefined,
        bgmVolume,
        overlayText: overlayText.trim() || undefined,
        subtitleText: subtitleText.trim() || undefined,
      };

      const form = new FormData();
      form.append('project', JSON.stringify(project));
      clips.forEach((c) => {
        if (c.sourceType === 'upload' && c.file) {
          form.append('uploadClips', c.file);
        }
      });

      const res = await fetch('/api/editor/export', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        video?: VideoGenerationRecord;
      };
      if (!res.ok || !data.video) {
        setErrorMsg(data.error || `Export failed (HTTP ${res.status}).`);
        return;
      }

      setExportedVideo(data.video);
      showToast('Edited MP4 video rendered and saved to Creations!', 'success');
      await refreshDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error exporting video.');
    } finally {
      setExporting(false);
    }
  };

  const activeClip = clips[selectedClipIndex];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Multi-Track Timeline Video Editor
            </h1>
            {isOwner && (
              <span className="text-xs font-mono text-amber-300">{OWNER_STATUS_BADGE}</span>
            )}
          </div>
          <p className="text-sm text-zinc-400">
            Merge AI-generated or uploaded MP4 clips with crossfade transitions, speed controls,
            voiceover narration mixing, background music, and burned-in captions.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Media Bin + Export Settings */}
        <form onSubmit={handleExport} className="lg:col-span-5 space-y-5" noValidate>
          <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-zinc-200">01. Add Video Clips</h2>
              <label className="px-3 py-1.5 rounded-lg border border-white/15 bg-[#090A0D] text-xs text-zinc-200 hover:bg-white/5 cursor-pointer inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                <span>Upload MP4</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={(e) => handleUploadLocalClip(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
            </div>

            {completedVideos.length === 0 ? (
              <p className="text-xs text-zinc-500">
                No completed AI videos yet — upload a local MP4 above or generate a clip in Video
                Studio.
              </p>
            ) : (
              <div className="max-h-40 overflow-y-auto divide-y divide-white/5">
                {completedVideos.map((g) => (
                  <div
                    key={g.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-zinc-300 truncate">{g.prompt}</span>
                    <button
                      type="button"
                      onClick={() => addGeneratedClip(g)}
                      className="px-2.5 py-1 rounded bg-white/10 text-white hover:bg-white/15 inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-4">
            <h2 className="text-xs font-semibold text-zinc-200">
              02. Audio Mixing, Transitions &amp; Captions
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ed-title" className="block text-[11px] text-zinc-400 mb-1">
                  Export Title
                </label>
                <input
                  id="ed-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="ed-res" className="block text-[11px] text-zinc-400 mb-1">
                  Output Resolution
                </label>
                <select
                  id="ed-res"
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value as VideoResolution)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                >
                  <option value="480p">480p SD</option>
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ed-trans" className="block text-[11px] text-zinc-400 mb-1">
                Scene Transition
              </label>
              <select
                id="ed-trans"
                value={transition}
                onChange={(e) =>
                  setTransition(e.target.value as VideoEditorExportRequest['transition'])
                }
                className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
              >
                <option value="fade">Crossfade</option>
                <option value="dissolve">Smooth Dissolve</option>
                <option value="wipeleft">Directional Wipe</option>
                <option value="slideleft">Slide Cut</option>
                <option value="none">Direct Hard Cut</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ed-voice" className="block text-[11px] text-zinc-400 mb-1">
                  Voiceover Narration Track
                </label>
                <select
                  id="ed-voice"
                  value={voiceAudioId}
                  onChange={(e) => setVoiceAudioId(e.target.value)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                >
                  <option value="">Keep Original Clip Audio</option>
                  {voiceTracks.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title} ({v.language})
                    </option>
                  ))}
                </select>
                <div className="flex justify-between text-[11px] text-zinc-400 mt-1">
                  <span>Voice Vol</span>
                  <span className="font-mono tabular-nums">{Math.round(voiceVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={2.0}
                  step={0.1}
                  value={voiceVolume}
                  onChange={(e) => setVoiceVolume(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>

              <div>
                <label htmlFor="ed-bgm" className="block text-[11px] text-zinc-400 mb-1">
                  Background Music Bed
                </label>
                <select
                  id="ed-bgm"
                  value={bgmAudioId}
                  onChange={(e) => setBgmAudioId(e.target.value)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                >
                  <option value="">None</option>
                  {bgmTracks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
                <div className="flex justify-between text-[11px] text-zinc-400 mt-1">
                  <span>BGM Vol</span>
                  <span className="font-mono tabular-nums">{Math.round(bgmVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1.0}
                  step={0.05}
                  value={bgmVolume}
                  onChange={(e) => setBgmVolume(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ed-overlay" className="block text-[11px] text-zinc-400 mb-1">
                Top Title Overlay Text (Optional)
              </label>
              <input
                id="ed-overlay"
                type="text"
                value={overlayText}
                onChange={(e) => setOverlayText(e.target.value)}
                placeholder="Displayed along top banner"
                className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label htmlFor="ed-sub" className="block text-[11px] text-zinc-400 mb-1">
                Bottom Subtitle Caption Text (Optional)
              </label>
              <input
                id="ed-sub"
                type="text"
                value={subtitleText}
                onChange={(e) => setSubtitleText(e.target.value)}
                placeholder="Burned cleanly into bottom caption bar"
                className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={exporting}
            className="w-full py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {exporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Rendering Final MP4...</span>
              </>
            ) : (
              <>
                <Scissors className="w-4 h-4" />
                <span>{firebaseUser ? 'Export Edited MP4' : 'Sign In to Export'}</span>
              </>
            )}
          </button>
        </form>

        {/* Right: Preview Monitor & Clip Timeline */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-white/10 bg-[#12141A] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                {exportedVideo ? 'Rendered Final Export' : 'Timeline Clip Monitor'}
              </h2>
              {exportedVideo && (
                <a
                  href={exportedVideo.videoUrl?.replace('/stream', '/download')}
                  download
                  className="px-3.5 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Export MP4</span>
                </a>
              )}
            </div>
            <div className="aspect-video bg-[#07080B] flex items-center justify-center p-4">
              {exportedVideo?.videoUrl ? (
                <video
                  key={exportedVideo.id}
                  src={exportedVideo.videoUrl}
                  controls
                  playsInline
                  className="w-full h-full object-contain rounded-lg"
                />
              ) : activeClip ? (
                <video
                  key={activeClip.id}
                  src={activeClip.previewUrl}
                  controls
                  playsInline
                  className="w-full h-full object-contain rounded-lg"
                />
              ) : (
                <div className="text-center space-y-2 max-w-sm">
                  <Film className="w-8 h-8 text-zinc-600 mx-auto" />
                  <p className="text-sm font-medium text-zinc-300">Timeline Empty</p>
                  <p className="text-xs text-zinc-500">
                    Add AI-generated clips or upload MP4 files on the left to arrange your cut.
                  </p>
                </div>
              )}
            </div>
          </div>

          <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Timeline Sequence ({clips.length} clip{clips.length === 1 ? '' : 's'})
              </h2>
              {exportedVideo && (
                <button
                  type="button"
                  onClick={() => setExportedVideo(null)}
                  className="text-xs text-amber-400 hover:underline"
                >
                  Switch back to Clip Preview
                </button>
              )}
            </div>

            {clips.length === 0 ? (
              <p className="text-xs text-zinc-500">No clips added to timeline yet.</p>
            ) : (
              <div className="space-y-2.5">
                {clips.map((c, idx) => (
                  <div
                    key={c.id}
                    className={`rounded-lg border p-3 space-y-2.5 bg-[#090A0D] ${
                      selectedClipIndex === idx ? 'border-amber-500/60' : 'border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClipIndex(idx);
                          setExportedVideo(null);
                        }}
                        className="text-left text-xs font-medium text-white truncate flex-1"
                      >
                        #{idx + 1} · {c.label}
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label="Move clip earlier"
                          onClick={() => moveClip(idx, -1)}
                          className="p-1 rounded border border-white/10 text-zinc-300 hover:text-white"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Move clip later"
                          onClick={() => moveClip(idx, 1)}
                          className="p-1 rounded border border-white/10 text-zinc-300 hover:text-white"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove clip"
                          onClick={() => removeClip(idx)}
                          className="p-1 rounded border border-white/10 text-red-300 hover:bg-red-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="text-zinc-400 block mb-0.5">Trim Start (s)</span>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={c.trimStartSec}
                          onChange={(e) => updateClip(idx, { trimStartSec: Number(e.target.value) })}
                          className="w-full rounded bg-[#12141A] border border-white/10 px-2 py-1 text-white font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <span className="text-zinc-400 block mb-0.5">Trim End (s, 0=full)</span>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={c.trimEndSec}
                          onChange={(e) => updateClip(idx, { trimEndSec: Number(e.target.value) })}
                          className="w-full rounded bg-[#12141A] border border-white/10 px-2 py-1 text-white font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <span className="text-zinc-400 block mb-0.5">Speed</span>
                        <select
                          value={c.speed}
                          onChange={(e) => updateClip(idx, { speed: Number(e.target.value) })}
                          className="w-full rounded bg-[#12141A] border border-white/10 px-2 py-1 text-white font-mono tabular-nums"
                        >
                          {[0.5, 0.75, 1, 1.25, 1.5, 2].map((sp) => (
                            <option key={sp} value={sp}>
                              {sp}x
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
