import { useState } from 'react';
import {
  AlertCircle,
  Copy,
  Download,
  FastForward,
  Film,
  Image as ImageIcon,
  Info,
  Mic,
  Pencil,
  Scissors,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type {
  AppRoute,
  StudioNavigationOptions,
  VideoGenerationRecord,
} from '../types/studio';
import {
  formatDurationLabel,
  formatGenerationStageLabel,
  formatMmSsDuration,
  OWNER_STATUS_BADGE,
} from '../utils/studioLogic';

interface CreationsPageProps {
  onNavigate: (route: AppRoute, options?: StudioNavigationOptions) => void;
}

type AssetTab = 'videos' | 'images' | 'audio' | 'characters';

export function CreationsPage({ onNavigate }: CreationsPageProps) {
  const {
    firebaseUser,
    isAdmin,
    isOwner,
    credits,
    generations,
    images,
    audioTracks,
    characters,
    queue,
    logs,
    transactions,
    openAuthModal,
    getIdToken,
    refreshDashboard,
    showToast,
  } = useAuth();

  const [assetTab, setAssetTab] = useState<AssetTab>('videos');
  const [filterStatus, setFilterStatus] = useState<'all' | 'completed' | 'failed' | 'active'>('all');
  const [selectedDetails, setSelectedDetails] = useState<VideoGenerationRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [brokenVideoIds, setBrokenVideoIds] = useState<Record<string, boolean>>({});
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');

  if (!firebaseUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <Film className="w-10 h-10 text-amber-400 mx-auto" />
        <h1 className="font-display text-3xl font-bold text-white">Creator Dashboard &amp; Library</h1>
        <p className="text-sm text-zinc-400">
          Sign in to inspect your generated videos, HD images, audio tracks, characters, credit
          balance, and MP4 downloads.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-6 py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
        >
          Sign In to View Dashboard
        </button>
      </div>
    );
  }

  const completedCount = generations.filter((g) => g.status === 'completed').length;
  const failedCount = generations.filter((g) => g.status === 'failed').length;
  const downloadedVideos = generations.filter((g) => (g.downloadCount ?? 0) > 0);

  const filteredGenerations = generations.filter((g) => {
    if (filterStatus === 'completed') return g.status === 'completed';
    if (filterStatus === 'failed') return g.status === 'failed';
    if (filterStatus === 'active') return g.status === 'queued' || g.status === 'processing';
    return true;
  });

  const handleDeleteVideo = async (id: string) => {
    setDeletingId(id);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/generations/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Unable to delete video.', 'error');
        return;
      }
      showToast('Video removed from your library.', 'info');
      await refreshDashboard();
    } finally {
      setDeletingId(null);
    }
  };

  const handleRenameVideo = async (id: string) => {
    const clean = renameDraft.trim();
    if (!clean) return;
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/generations/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ projectTitle: clean }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Unable to rename project.', 'error');
        return;
      }
      setRenamingId(null);
      setRenameDraft('');
      showToast('Project title updated.', 'success');
      await refreshDashboard();
    } catch {
      showToast('Unable to rename project.', 'error');
    }
  };

  const handleDeleteAsset = async (endpoint: 'images' | 'audio' | 'characters', id: string) => {
    setDeletingId(id);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/${endpoint}/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        showToast('Unable to delete item.', 'error');
        return;
      }
      showToast('Asset deleted from your library.', 'info');
      await refreshDashboard();
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Creator Dashboard &amp; Multi-Media Library
            </h1>
            {isOwner && (
              <span className="text-xs font-mono font-semibold text-amber-300">
                {OWNER_STATUS_BADGE}
              </span>
            )}
          </div>
          <p className="text-sm text-zinc-400">
            Manage generated videos, HD images, Hindi/Bengali/English voiceovers, saved characters,
            and credit logs.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 whitespace-nowrap"
          >
            + New Video
          </button>
          <button
            type="button"
            onClick={() => onNavigate('video-editor')}
            className="px-4 py-2 rounded-lg border border-white/15 bg-[#12141A] text-white font-medium text-xs hover:bg-white/5 whitespace-nowrap"
          >
            Open Editor
          </button>
        </div>
      </div>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">
            {isOwner || isAdmin ? 'Owner Access' : 'Available Credits'}
          </p>
          <p className="font-display text-2xl font-bold text-amber-400 tabular-nums">
            {isOwner || isAdmin ? 'Unlimited' : credits?.balance ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">Videos ({completedCount} done)</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {generations.length}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">HD Images</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {images.length}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">Audio Tracks</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {audioTracks.length}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">Saved Characters</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {characters.length}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">Queue / Failed</p>
          <p className="font-display text-2xl font-bold text-emerald-400 tabular-nums">
            {queue.length} / <span className="text-red-400">{failedCount}</span>
          </p>
        </div>
      </div>

      {/* Asset Type Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex p-1 rounded-lg bg-[#12141A] border border-white/10">
          {(
            [
              { id: 'videos', label: `Videos (${generations.length})`, icon: Film },
              { id: 'images', label: `Images (${images.length})`, icon: ImageIcon },
              { id: 'audio', label: `Audio (${audioTracks.length})`, icon: Mic },
              { id: 'characters', label: `Characters (${characters.length})`, icon: UserCheck },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setAssetTab(t.id)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  assetTab === t.id
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {assetTab === 'videos' && (
          <div className="inline-flex p-1 rounded-lg bg-[#12141A] border border-white/10">
            {(['all', 'completed', 'active', 'failed'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                  filterStatus === status
                    ? 'bg-[#1F232E] text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {status === 'active' ? 'In Queue' : status}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Videos Grid */}
      {assetTab === 'videos' && (
        <>
          {filteredGenerations.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#12141A] p-12 text-center space-y-3">
              <Film className="w-8 h-8 text-zinc-500 mx-auto" />
              <h2 className="text-base font-semibold text-white">No video generations yet</h2>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                Submit a Text-to-Video, Image-to-Video, or Video-to-Video prompt in the Studio.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="mt-2 px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400"
              >
                Go to Video Generator
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredGenerations.map((gen) => (
                <article
                  key={gen.id}
                  className="rounded-xl border border-white/10 bg-[#12141A] overflow-hidden flex flex-col"
                >
                  <div className="aspect-video bg-[#07080B] flex items-center justify-center">
                    {gen.status === 'completed' && gen.videoUrl && !brokenVideoIds[gen.id] ? (
                      <video
                        src={gen.videoUrl}
                        controls
                        playsInline
                        onError={() => setBrokenVideoIds((prev) => ({ ...prev, [gen.id]: true }))}
                        className="w-full h-full object-contain"
                      />
                    ) : gen.status === 'completed' && brokenVideoIds[gen.id] ? (
                      <div className="p-4 text-center space-y-1">
                        <AlertCircle className="w-6 h-6 text-amber-400 mx-auto" />
                        <p className="text-xs text-zinc-300">Video preview unavailable</p>
                      </div>
                    ) : gen.status === 'failed' ? (
                      <div className="p-4 text-center space-y-1.5">
                        <AlertCircle className="w-6 h-6 text-red-400 mx-auto" />
                        <p className="text-xs font-medium text-red-200">Generation Failed</p>
                        <p className="text-[11px] text-zinc-400 line-clamp-3">{gen.errorMessage}</p>
                      </div>
                    ) : (
                      <div className="p-4 text-center space-y-1.5">
                        <p className="text-xs font-semibold text-amber-400">
                          {formatGenerationStageLabel(gen.generationStage, gen.status)}
                          {!gen.progressIndeterminate && gen.progressPercent > 0
                            ? ` (${gen.progressPercent}%)`
                            : ''}
                        </p>
                        <p className="text-[11px] text-zinc-400">{gen.modelName}</p>
                      </div>
                    )}
                  </div>

                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                        <span className="truncate tabular-nums">
                          {gen.modelName} · {gen.resolution} ·{' '}
                          {formatMmSsDuration(gen.actualDurationSeconds ?? gen.durationSeconds)}
                        </span>
                        <span
                          className={
                            gen.status === 'completed'
                              ? 'text-emerald-400 font-medium'
                              : gen.status === 'failed'
                              ? 'text-red-400 font-medium'
                              : 'text-amber-400 font-medium'
                          }
                        >
                          {formatGenerationStageLabel(gen.generationStage, gen.status)}
                        </span>
                      </div>

                      {renamingId === gen.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            maxLength={80}
                            placeholder="Project name..."
                            className="flex-1 rounded bg-[#090A0D] border border-amber-500/50 px-2 py-1 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameVideo(gen.id)}
                            className="px-2 py-1 rounded bg-amber-500 text-zinc-950 text-[11px] font-semibold"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="px-2 py-1 rounded bg-white/10 text-zinc-300 text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm font-medium text-zinc-100 line-clamp-2">
                          {gen.projectTitle || gen.prompt}
                        </p>
                      )}

                      {gen.qualityControl && (
                        <p className="text-[11px] text-zinc-400">
                          QA: {gen.qualityControl.audioWorking ? 'Audio verified' : 'Silent'} ·{' '}
                          {gen.qualityControl.lipSyncStatus.replace(/_/g, ' ')}
                        </p>
                      )}
                      {gen.fallbackUsed && (
                        <p className="text-[11px] text-amber-300">
                          Free fallback used ({gen.modelName})
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedDetails(gen)}
                          title="Generation Details"
                          aria-label={`View generation details for ${gen.id}`}
                          className="p-1.5 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5"
                        >
                          <Info className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(gen.id);
                            setRenameDraft(gen.projectTitle || gen.prompt.slice(0, 60));
                          }}
                          title="Rename Project"
                          aria-label={`Rename project ${gen.id}`}
                          className="p-1.5 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(
                              gen.mode === 'image-to-video'
                                ? 'image-to-video'
                                : gen.mode === 'video-to-video'
                                ? 'video-to-video'
                                : 'studio',
                              {
                                style: gen.style,
                                prompt: gen.prompt,
                                characterId: gen.characterId,
                                workflowPreset: gen.workflowPreset,
                              }
                            )
                          }
                          title="Duplicate Settings to Studio"
                          aria-label={`Duplicate settings for ${gen.id}`}
                          className="p-1.5 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {gen.status === 'completed' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate('video-to-video', {
                                  extendGenId: gen.id,
                                  workflowPreset: 'extend-video',
                                  style: gen.style,
                                  prompt: `Seamless continuation of: ${gen.prompt}`,
                                  characterId: gen.characterId,
                                })
                              }
                              title="Extend Video Scene"
                              aria-label={`Extend video ${gen.id}`}
                              className="p-1.5 rounded-lg border border-white/10 text-amber-300 hover:bg-white/5"
                            >
                              <FastForward className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate('video-editor', { editorGenId: gen.id })}
                              title="Open in Timeline Editor"
                              aria-label={`Edit video ${gen.id} in Video Editor`}
                              className="p-1.5 rounded-lg border border-white/10 text-amber-300 hover:bg-white/5"
                            >
                              <Scissors className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={deletingId === gen.id}
                          onClick={() => handleDeleteVideo(gen.id)}
                          title="Delete Video"
                          aria-label={`Delete video ${gen.id}`}
                          className="p-1.5 rounded-lg border border-white/10 text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {gen.status === 'completed' && gen.videoUrl && (
                        <a
                          href={gen.videoUrl.replace('/stream', '/download')}
                          download
                          onClick={() => setTimeout(() => void refreshDashboard(), 1200)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5 shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>MP4</span>
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* Images Grid */}
      {assetTab === 'images' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {images.length === 0 ? (
            <div className="col-span-full rounded-xl border border-white/10 bg-[#12141A] p-10 text-center space-y-3">
              <p className="text-sm text-zinc-400">No generated images yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('image-studio')}
                className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold"
              >
                Open AI Image Studio
              </button>
            </div>
          ) : (
            images.map((img) => (
              <div
                key={img.id}
                className="rounded-xl border border-white/10 bg-[#12141A] overflow-hidden flex flex-col"
              >
                <div className="aspect-square bg-black">
                  <img
                    src={img.imageUrl}
                    alt={img.prompt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3.5 space-y-2 text-xs flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-zinc-400">
                      {img.style} · {img.width}x{img.height}
                    </p>
                    <p className="text-zinc-100 line-clamp-2 mt-1">{img.prompt}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      disabled={deletingId === img.id}
                      onClick={() => handleDeleteAsset('images', img.id)}
                      className="text-red-300 hover:text-red-200"
                    >
                      Delete
                    </button>
                    <a
                      href={img.imageUrl.replace('/stream', '/download')}
                      download
                      className="text-amber-400 font-semibold hover:underline"
                    >
                      Download
                    </a>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Audio Tracks */}
      {assetTab === 'audio' && (
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
          {audioTracks.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-zinc-400">No audio voiceovers or BGM tracks yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('audio-studio')}
                className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold"
              >
                Open Audio Studio
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {audioTracks.map((tr) => (
                <div key={tr.id} className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-medium text-white truncate">{tr.title}</p>
                    <p className="text-xs text-zinc-400 font-mono">
                      {tr.kind} · {tr.voiceName} · {tr.language} · {tr.durationSeconds}s
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <audio controls src={tr.audioUrl} className="h-8" />
                    <a
                      href={tr.audioUrl.replace('/stream', '/download')}
                      download
                      className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs"
                    >
                      WAV
                    </a>
                    <button
                      type="button"
                      disabled={deletingId === tr.id}
                      onClick={() => handleDeleteAsset('audio', tr.id)}
                      className="p-2 rounded-lg border border-white/10 text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Characters */}
      {assetTab === 'characters' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {characters.length === 0 ? (
            <div className="col-span-full rounded-xl border border-white/10 bg-[#12141A] p-10 text-center space-y-3">
              <p className="text-sm text-zinc-400">No saved AI characters yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('character-studio')}
                className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold"
              >
                Open Character Studio
              </button>
            </div>
          ) : (
            characters.map((ch) => (
              <div
                key={ch.id}
                className="rounded-xl border border-white/10 bg-[#12141A] p-4 flex items-center gap-3.5"
              >
                <div className="w-16 h-16 rounded-lg overflow-hidden bg-black shrink-0 flex items-center justify-center">
                  {ch.portraitUrl ? (
                    <img
                      src={ch.portraitUrl}
                      alt={ch.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <UserCheck className="w-6 h-6 text-zinc-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-semibold text-white truncate">{ch.name}</p>
                  <p className="text-xs text-zinc-400 truncate">
                    {ch.gender} · {ch.preferredLanguage}
                  </p>
                  <div className="flex gap-3 text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigate('studio', { characterId: ch.id })}
                      className="text-amber-400 hover:underline font-medium"
                    >
                      Use in Video
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAsset('characters', ch.id)}
                      className="text-red-300 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Download History */}
      <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Download History</h2>
          <span className="text-xs text-zinc-400 tabular-nums">
            {downloadedVideos.length} downloaded video{downloadedVideos.length === 1 ? '' : 's'}
          </span>
        </div>
        {downloadedVideos.length === 0 ? (
          <p className="text-xs text-zinc-500">
            No MP4 downloads recorded yet. Click MP4 on any completed video to log it here.
          </p>
        ) : (
          <div className="divide-y divide-white/5 max-h-60 overflow-y-auto">
            {downloadedVideos.map((v) => (
              <div
                key={v.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="text-zinc-200 truncate">{v.prompt}</p>
                  <p className="text-[11px] text-zinc-500 font-mono">
                    {v.modelName} · {v.resolution} · {formatDurationLabel(v.durationSeconds)}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                  <span className="text-emerald-400">{v.downloadCount ?? 0} downloads</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Credit Transaction History & Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Credit Transaction History</h2>
          {transactions.length === 0 ? (
            <p className="text-xs text-zinc-500">No credit transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/5 max-h-72 overflow-y-auto">
              {transactions.slice(0, 20).map((tx) => (
                <div
                  key={tx.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-zinc-200 truncate">{tx.description}</p>
                    <p className="text-[11px] text-zinc-500 font-mono">
                      {tx.type} · {new Date(tx.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums shrink-0 ${
                      tx.amount > 0
                        ? 'text-emerald-400'
                        : tx.amount < 0
                        ? 'text-amber-400'
                        : 'text-zinc-400'
                    }`}
                  >
                    {tx.amount > 0 ? `+${tx.amount}` : tx.amount} cr
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Recent Generation Activity</h2>
          {logs.length === 0 ? (
            <p className="text-xs text-zinc-500">No generation activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/5 max-h-72 overflow-y-auto">
              {logs.slice(0, 20).map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <span className="text-zinc-300">{log.message}</span>
                  <span className="text-zinc-500 font-mono tabular-nums shrink-0">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Details Modal */}
      {selectedDetails && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl bg-[#12141A] border border-white/10 p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Generation &amp; QC Details</h3>
              <button
                type="button"
                onClick={() => setSelectedDetails(null)}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-zinc-500">ID</dt>
                <dd className="font-mono text-zinc-200">{selectedDetails.id}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Model</dt>
                <dd className="text-zinc-200">{selectedDetails.modelName}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Mode</dt>
                <dd className="text-zinc-200">{selectedDetails.mode}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Format</dt>
                <dd className="text-zinc-200 tabular-nums">
                  {selectedDetails.resolution} · {selectedDetails.aspectRatio}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Requested Video Duration</dt>
                <dd className="font-mono text-zinc-200 tabular-nums">
                  {formatMmSsDuration(selectedDetails.durationSeconds)} ({formatDurationLabel(selectedDetails.durationSeconds)})
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Actual Generated Duration</dt>
                <dd className="font-mono text-emerald-300 tabular-nums">
                  {selectedDetails.actualDurationSeconds
                    ? `${formatMmSsDuration(selectedDetails.actualDurationSeconds)} (${selectedDetails.actualDurationSeconds}s)`
                    : '--:--'}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Total Processing Time</dt>
                <dd className="font-mono text-zinc-200 tabular-nums">
                  {selectedDetails.processingTimeSeconds
                    ? formatMmSsDuration(selectedDetails.processingTimeSeconds)
                    : '--:--'}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Workflow Preset</dt>
                <dd className="text-zinc-200">{selectedDetails.workflowPreset ?? 'standard'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-zinc-500">Prompt</dt>
                <dd className="text-zinc-200 mt-0.5">{selectedDetails.prompt}</dd>
              </div>
              {selectedDetails.qualityControl && (
                <div className="col-span-2 rounded-lg bg-[#090A0D] border border-white/10 p-3 space-y-1">
                  <dt className="text-zinc-400 font-semibold">Quality Control Notes</dt>
                  <dd className="text-zinc-200">{selectedDetails.qualityControl.lipSyncDetail}</dd>
                  {selectedDetails.qualityControl.notes.map((n, i) => (
                    <dd key={i} className="text-zinc-400 text-[11px]">
                      · {n}
                    </dd>
                  ))}
                </div>
              )}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
