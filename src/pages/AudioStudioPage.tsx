import React, { useState } from 'react';
import {
  AlertTriangle,
  Captions,
  Copy,
  Download,
  Loader2,
  Mic,
  Music,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AudioTrackRecord, StudioLanguage, VoiceGender } from '../types/studio';
import { OWNER_STATUS_BADGE } from '../utils/studioLogic';

const VOICE_OPTIONS: { value: string; label: string; gender: VoiceGender }[] = [
  { value: 'Kore', label: 'Kore · Natural Warm Female', gender: 'female' },
  { value: 'Zephyr', label: 'Zephyr · Clear Studio Female', gender: 'female' },
  { value: 'Charon', label: 'Charon · Deep Cinema Male', gender: 'male' },
  { value: 'Fenrir', label: 'Fenrir · Energetic Narrator Male', gender: 'male' },
  { value: 'Puck', label: 'Puck · Friendly Conversational Male', gender: 'male' },
];

const MOOD_PRESETS = [
  { id: 'cinema-drama', label: 'Cinematic Drama Underscore' },
  { id: 'action-pulse', label: 'Action Pulse Percussion' },
  { id: 'horror-suspense', label: 'Horror & Suspense Drone' },
  { id: 'comedy-light', label: 'Comedy Light Plucked Rhythm' },
  { id: 'romantic-warm', label: 'Romantic Warm Chord Pad' },
  { id: 'educational-calm', label: 'Educational Documentary Calm' },
  { id: 'train-rails', label: 'Train Wheels & Railway Ambience' },
  { id: 'nature-wind', label: 'Nature Wind & Forest Breeze' },
];

export function AudioStudioPage() {
  const {
    firebaseUser,
    isOwner,
    audioTracks,
    getIdToken,
    openAuthModal,
    refreshDashboard,
    showToast,
  } = useAuth();

  const [tab, setTab] = useState<'tts' | 'sfx'>('tts');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [language, setLanguage] = useState<StudioLanguage>('hi-IN');
  const [gender, setGender] = useState<VoiceGender>('female');
  const [voiceName, setVoiceName] = useState<string>('Kore');
  const [stylePrompt, setStylePrompt] = useState('');
  const [speed, setSpeed] = useState<number>(1.0);

  const [sfxMood, setSfxMood] = useState('cinema-drama');
  const [sfxDuration, setSfxDuration] = useState(12);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTrack, setActiveTrack] = useState<AudioTrackRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleGenderChange = (nextGender: VoiceGender) => {
    setGender(nextGender);
    const firstMatch = VOICE_OPTIONS.find((v) => v.gender === nextGender);
    if (firstMatch) setVoiceName(firstMatch.value);
  };

  const handleGenerateTts = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }
    if (text.trim().length < 2) {
      setErrorMsg('Enter dialogue or narration text (at least 2 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/audio/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim() || undefined,
          text,
          language,
          gender,
          voiceName,
          stylePrompt: stylePrompt.trim() || undefined,
          speed,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        track?: AudioTrackRecord;
      };
      if (!res.ok || !data.track) {
        setErrorMsg(data.error || `Speech synthesis failed (HTTP ${res.status}).`);
        return;
      }
      setActiveTrack(data.track);
      showToast('Voiceover & synchronized subtitles created.', 'success');
      await refreshDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error synthesizing speech.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateSfx = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }

    setSubmitting(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/audio/sfx', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mood: sfxMood,
          title: title.trim() || undefined,
          durationSeconds: sfxDuration,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        track?: AudioTrackRecord;
      };
      if (!res.ok || !data.track) {
        setErrorMsg(data.error || `Soundscape generation failed (HTTP ${res.status}).`);
        return;
      }
      setActiveTrack(data.track);
      showToast('BGM / SFX audio bed synthesized.', 'success');
      await refreshDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error creating audio bed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/audio/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        showToast('Failed to remove audio track.', 'error');
        return;
      }
      if (activeTrack?.id === id) setActiveTrack(null);
      showToast('Audio track removed.', 'info');
      await refreshDashboard();
    } finally {
      setDeletingId(null);
    }
  };

  const downloadSrt = (track: AudioTrackRecord) => {
    if (!track.subtitleSrt) return;
    const blob = new Blob([track.subtitleSrt], { type: 'application/x-subrip;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subtitles-${track.id}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Video Audio, Voice &amp; Subtitles Studio
            </h1>
            {isOwner && (
              <span className="text-xs font-mono text-amber-300">{OWNER_STATUS_BADGE}</span>
            )}
          </div>
          <p className="text-sm text-zinc-400">
            Synthesize natural female and male narration in Hindi, Bengali, and English with timed
            .srt/.vtt subtitles, or build balanced BGM and sound effects beds.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-lg bg-[#12141A] border border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => setTab('tts')}
            className={`px-3.5 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              tab === 'tts'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>AI Voice &amp; Subtitles</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('sfx')}
            className={`px-3.5 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              tab === 'sfx'
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span>BGM &amp; Sound Effects</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5">
          {tab === 'tts' ? (
            <form onSubmit={handleGenerateTts} className="space-y-5" noValidate>
              <div className="space-y-2">
                <label htmlFor="audio-title" className="block text-xs font-semibold text-zinc-200">
                  Track Title (Optional)
                </label>
                <input
                  id="audio-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Hindi Train Science Narration"
                  className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3.5 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label htmlFor="audio-lang" className="block text-xs font-semibold text-zinc-200">
                    Spoken Language
                  </label>
                  <select
                    id="audio-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as StudioLanguage)}
                    className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="hi-IN">Hindi (हिन्दी)</option>
                    <option value="bn-IN">Bengali (বাংলা)</option>
                    <option value="en-US">English</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-zinc-200">Voice Gender</span>
                  <div className="flex gap-2">
                    {(['female', 'male'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => handleGenderChange(g)}
                        className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium border capitalize transition-colors ${
                          gender === g
                            ? 'bg-amber-500 text-zinc-950 border-amber-500 font-semibold'
                            : 'bg-[#12141A] border-white/10 text-zinc-300'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="audio-voice" className="block text-xs font-semibold text-zinc-200">
                  AI Voice Actor
                </label>
                <select
                  id="audio-voice"
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="audio-text" className="block text-xs font-semibold text-zinc-200">
                  Dialogue / Narration Script
                </label>
                <textarea
                  id="audio-text"
                  rows={4}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="क्या आपने कभी सोचा है कि इतनी भारी ट्रेन सिर्फ दो पटरियों पर कैसे चलती है?"
                  className="w-full rounded-xl bg-[#12141A] border border-white/10 p-3.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label htmlFor="audio-style" className="block text-xs font-semibold text-zinc-200">
                    Emotion / Delivery Tone
                  </label>
                  <input
                    id="audio-style"
                    type="text"
                    value={stylePrompt}
                    onChange={(e) => setStylePrompt(e.target.value)}
                    placeholder="e.g. calm documentary narrator, curious"
                    className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3 py-2 text-xs text-white placeholder-zinc-500"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="audio-speed" className="font-semibold text-zinc-200">
                      Speech Speed
                    </label>
                    <span className="font-mono text-amber-400 tabular-nums">{speed.toFixed(2)}x</span>
                  </div>
                  <input
                    id="audio-speed"
                    type="range"
                    min={0.75}
                    max={1.35}
                    step={0.05}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    className="w-full accent-amber-500"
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
                disabled={submitting}
                className="w-full py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Synthesizing Voiceover...</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>{firebaseUser ? 'Generate Voice + Subtitles' : 'Sign In to Synthesize'}</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleGenerateSfx} className="space-y-5" noValidate>
              <div className="space-y-2">
                <label htmlFor="sfx-title" className="block text-xs font-semibold text-zinc-200">
                  Soundtrack Label
                </label>
                <input
                  id="sfx-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Optional custom label"
                  className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3.5 py-2 text-sm text-white placeholder-zinc-500"
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="sfx-mood" className="block text-xs font-semibold text-zinc-200">
                  Genre Mood / Realistic Soundscape
                </label>
                <select
                  id="sfx-mood"
                  value={sfxMood}
                  onChange={(e) => setSfxMood(e.target.value)}
                  className="w-full rounded-lg bg-[#12141A] border border-white/10 px-3.5 py-2.5 text-sm text-white"
                >
                  {MOOD_PRESETS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <label htmlFor="sfx-dur" className="font-semibold text-zinc-200">
                    Duration
                  </label>
                  <span className="font-mono text-amber-400 tabular-nums">{sfxDuration}s</span>
                </div>
                <input
                  id="sfx-dur"
                  type="range"
                  min={4}
                  max={60}
                  step={2}
                  value={sfxDuration}
                  onChange={(e) => setSfxDuration(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Synthesizing Soundscape...</span>
                  </>
                ) : (
                  <>
                    <Music className="w-4 h-4" />
                    <span>{firebaseUser ? 'Generate WAV Soundbed' : 'Sign In to Synthesize'}</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
              <h2 className="text-sm font-semibold text-white">Active Audio Player &amp; Subtitles</h2>
              {activeTrack && (
                <span className="text-xs font-mono text-zinc-400 tabular-nums">
                  {activeTrack.voiceName} · {activeTrack.language} · {activeTrack.durationSeconds}s
                </span>
              )}
            </div>

            {activeTrack ? (
              <div className="space-y-4">
                <p className="text-sm font-medium text-white">{activeTrack.title}</p>
                <audio key={activeTrack.id} controls src={activeTrack.audioUrl} className="w-full" />

                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={activeTrack.audioUrl.replace('/stream', '/download')}
                    download
                    className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download WAV</span>
                  </a>
                  {activeTrack.subtitleSrt && (
                    <>
                      <button
                        type="button"
                        onClick={() => downloadSrt(activeTrack)}
                        className="px-3.5 py-2 rounded-lg border border-white/15 text-xs text-zinc-200 hover:bg-white/5 inline-flex items-center gap-1.5"
                      >
                        <Captions className="w-3.5 h-3.5 text-amber-400" />
                        <span>Download .SRT</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(activeTrack.subtitleSrt || '');
                          showToast('Subtitles copied to clipboard.', 'success');
                        }}
                        className="px-3.5 py-2 rounded-lg border border-white/15 text-xs text-zinc-200 hover:bg-white/5 inline-flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy .SRT</span>
                      </button>
                    </>
                  )}
                </div>

                {activeTrack.subtitleSrt && (
                  <div className="rounded-lg bg-[#090A0D] border border-white/10 p-3 space-y-1">
                    <p className="text-[11px] font-semibold text-zinc-400">
                      Synchronized SRT Subtitles
                    </p>
                    <pre className="text-xs font-mono text-zinc-200 whitespace-pre-wrap max-h-40 overflow-y-auto">
                      {activeTrack.subtitleSrt}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-zinc-500 py-8 text-center">
                Generate a Hindi, Bengali, or English voiceover or select any saved track below.
              </p>
            )}
          </div>

          <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Saved Audio Library</h2>
            {audioTracks.length === 0 ? (
              <p className="text-xs text-zinc-500">No saved voiceovers or BGM tracks yet.</p>
            ) : (
              <div className="divide-y divide-white/5 max-h-80 overflow-y-auto">
                {audioTracks.map((tr) => (
                  <div
                    key={tr.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveTrack(tr)}
                      className="text-left min-w-0 flex-1 hover:text-amber-300"
                    >
                      <p className="font-medium text-white truncate">{tr.title}</p>
                      <p className="text-[11px] text-zinc-400 font-mono">
                        {tr.kind} · {tr.voiceName} · {tr.language} · {tr.durationSeconds}s
                      </p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={tr.audioUrl.replace('/stream', '/download')}
                        download
                        className="px-2.5 py-1 rounded border border-white/15 text-zinc-200 hover:bg-white/5"
                      >
                        WAV
                      </a>
                      <button
                        type="button"
                        disabled={deletingId === tr.id}
                        aria-label={`Delete audio ${tr.id}`}
                        onClick={() => handleDelete(tr.id)}
                        className="p-1.5 rounded border border-white/10 text-red-300 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
