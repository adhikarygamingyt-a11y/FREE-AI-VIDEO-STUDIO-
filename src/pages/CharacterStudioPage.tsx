import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Film,
  Loader2,
  MessageSquare,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type {
  AiCharacterRecord,
  AppRoute,
  GeneratedImageRecord,
  ImageStyleId,
  StudioLanguage,
  StudioNavigationOptions,
  VideoGenerationRecord,
  VoiceGender,
} from '../types/studio';
import { IMAGE_STYLES, OWNER_STATUS_BADGE } from '../utils/studioLogic';

interface CharacterStudioPageProps {
  onNavigate: (route: AppRoute, options?: StudioNavigationOptions) => void;
}

export function CharacterStudioPage({ onNavigate }: CharacterStudioPageProps) {
  const {
    firebaseUser,
    isOwner,
    characters,
    getIdToken,
    openAuthModal,
    refreshDashboard,
    showToast,
  } = useAuth();

  const [name, setName] = useState('');
  const [gender, setGender] = useState<'female' | 'male' | 'non-binary'>('female');
  const [ageGroup, setAgeGroup] = useState('26-year-old fictional adult');
  const [facialFeatures, setFacialFeatures] = useState('warm expressive brown eyes, clear skin, soft natural smile');
  const [hairStyle, setHairStyle] = useState('shoulder-length dark wavy hair');
  const [outfit, setOutfit] = useState('tailored charcoal blazer over cream cotton shirt');
  const [background, setBackground] = useState('soft natural window daylight studio');
  const [voiceGender, setVoiceGender] = useState<VoiceGender>('female');
  const [preferredLanguage, setPreferredLanguage] = useState<StudioLanguage>('hi-IN');
  const [style, setStyle] = useState<ImageStyleId>('realistic-character');

  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedChar, setSelectedChar] = useState<AiCharacterRecord | null>(null);
  const [scenePrompt, setScenePrompt] = useState('walking through a sun-dappled botanical garden in calm morning light');
  const [renderingScene, setRenderingScene] = useState(false);
  const [renderedSceneImg, setRenderedSceneImg] = useState<GeneratedImageRecord | null>(null);

  const [avatarDialogue, setAvatarDialogue] = useState('');
  const [renderingAvatar, setRenderingAvatar] = useState(false);
  const [avatarVideo, setAvatarVideo] = useState<VideoGenerationRecord | null>(null);

  useEffect(() => {
    if (!selectedChar && characters.length > 0) {
      setSelectedChar(characters[0]);
    }
  }, [characters, selectedChar]);

  const handleCreateCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }
    if (name.trim().length < 2) {
      setErrorMsg('Enter a character name (at least 2 characters).');
      return;
    }

    setCreating(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/characters', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          gender,
          ageGroup,
          facialFeatures,
          hairStyle,
          outfit,
          background,
          voiceGender,
          preferredLanguage,
          style,
          generatePortrait: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        character?: AiCharacterRecord;
      };
      if (!res.ok || !data.character) {
        setErrorMsg(data.error || `Failed creating character (HTTP ${res.status}).`);
        return;
      }
      setSelectedChar(data.character);
      setName('');
      showToast(`Character "${data.character.name}" created with locked reference portrait.`, 'success');
      await refreshDashboard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error creating character.');
    } finally {
      setCreating(false);
    }
  };

  const handleRenderScene = async () => {
    if (!selectedChar || !firebaseUser) return;
    setRenderingScene(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/characters/${selectedChar.id}/render-scene`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ scenePrompt, aspectRatio: '16:9' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        image?: GeneratedImageRecord;
      };
      if (!res.ok || !data.image) {
        setErrorMsg(data.error || 'Consistent scene render failed.');
        return;
      }
      setRenderedSceneImg(data.image);
      showToast('Consistent character scene generated.', 'success');
      await refreshDashboard();
    } finally {
      setRenderingScene(false);
    }
  };

  const handleTalkingAvatar = async () => {
    if (!selectedChar || !firebaseUser) return;
    if (avatarDialogue.trim().length < 2) {
      setErrorMsg('Enter dialogue speech text for the talking avatar.');
      return;
    }
    setRenderingAvatar(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/characters/${selectedChar.id}/talking-avatar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          dialogue: avatarDialogue,
          language: selectedChar.preferredLanguage,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        video?: VideoGenerationRecord;
      };
      if (!res.ok || !data.video) {
        setErrorMsg(data.error || 'Talking avatar generation failed.');
        return;
      }
      setAvatarVideo(data.video);
      showToast('Synchronized Talking Avatar MP4 created!', 'success');
      await refreshDashboard();
    } finally {
      setRenderingAvatar(false);
    }
  };

  const handleDeleteCharacter = async (id: string) => {
    const token = await getIdToken();
    const res = await fetch(`/api/characters/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      if (selectedChar?.id === id) setSelectedChar(null);
      showToast('Character profile removed.', 'info');
      await refreshDashboard();
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              AI Character Consistency &amp; Talking Avatar Studio
            </h1>
            {isOwner && (
              <span className="text-xs font-mono text-amber-300">{OWNER_STATUS_BADGE}</span>
            )}
          </div>
          <p className="text-sm text-zinc-400">
            Design persistent fictional adult characters with locked facial appearance, wardrobe, and
            voice identity. Render consistent multi-scene images or talking-head videos without random
            character substitutions.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <form onSubmit={handleCreateCharacter} className="lg:col-span-5 space-y-4" noValidate>
          <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white inline-flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-amber-400" />
              <span>Create Locked Character Profile</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="char-name" className="block text-xs font-medium text-zinc-300 mb-1">
                  Character Name
                </label>
                <input
                  id="char-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aarav / Meera"
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label htmlFor="char-gender" className="block text-xs font-medium text-zinc-300 mb-1">
                  Gender
                </label>
                <select
                  id="char-gender"
                  value={gender}
                  onChange={(e) => {
                    const g = e.target.value as 'female' | 'male' | 'non-binary';
                    setGender(g);
                    if (g === 'male') setVoiceGender('male');
                    if (g === 'female') setVoiceGender('female');
                  }}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                >
                  <option value="female">Adult Female</option>
                  <option value="male">Adult Male</option>
                  <option value="non-binary">Adult Non-Binary</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="char-age" className="block text-xs font-medium text-zinc-300 mb-1">
                  Adult Age Profile
                </label>
                <input
                  id="char-age"
                  type="text"
                  value={ageGroup}
                  onChange={(e) => setAgeGroup(e.target.value)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="char-style" className="block text-xs font-medium text-zinc-300 mb-1">
                  Portrait Render Style
                </label>
                <select
                  id="char-style"
                  value={style}
                  onChange={(e) => setStyle(e.target.value as ImageStyleId)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                >
                  {IMAGE_STYLES.filter(
                    (s) => s.id !== 'anatomy-medical' && s.id !== 'reproductive-anatomy'
                  ).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="char-face" className="block text-xs font-medium text-zinc-300 mb-1">
                Facial Features
              </label>
              <input
                id="char-face"
                type="text"
                value={facialFeatures}
                onChange={(e) => setFacialFeatures(e.target.value)}
                className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="char-hair" className="block text-xs font-medium text-zinc-300 mb-1">
                  Hair Style
                </label>
                <input
                  id="char-hair"
                  type="text"
                  value={hairStyle}
                  onChange={(e) => setHairStyle(e.target.value)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="char-outfit" className="block text-xs font-medium text-zinc-300 mb-1">
                  Consistent Outfit
                </label>
                <input
                  id="char-outfit"
                  type="text"
                  value={outfit}
                  onChange={(e) => setOutfit(e.target.value)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="char-lang" className="block text-xs font-medium text-zinc-300 mb-1">
                  Voice Language
                </label>
                <select
                  id="char-lang"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as StudioLanguage)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                >
                  <option value="hi-IN">Hindi (हिन्दी)</option>
                  <option value="bn-IN">Bengali (বাংলা)</option>
                  <option value="en-US">English</option>
                </select>
              </div>
              <div>
                <label htmlFor="char-vgender" className="block text-xs font-medium text-zinc-300 mb-1">
                  Voice Gender
                </label>
                <select
                  id="char-vgender"
                  value={voiceGender}
                  onChange={(e) => setVoiceGender(e.target.value as VoiceGender)}
                  className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                >
                  <option value="female">Female Voice</option>
                  <option value="male">Male Voice</option>
                </select>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full py-2.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {creating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating Character Portrait...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{firebaseUser ? 'Create Character + Portrait' : 'Sign In to Create'}</span>
                </>
              )}
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Your Locked AI Characters</h2>
            {characters.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Create a character on the left to lock their face, clothing, and voice across
                images and multi-scene videos.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {characters.map((ch) => (
                  <div
                    key={ch.id}
                    className={`rounded-xl border p-3 flex items-center gap-3 bg-[#090A0D] ${
                      selectedChar?.id === ch.id ? 'border-amber-500' : 'border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedChar(ch)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left"
                    >
                      <div className="w-14 h-14 rounded-lg overflow-hidden bg-zinc-900 border border-white/10 shrink-0 flex items-center justify-center">
                        {ch.portraitUrl ? (
                          <img
                            src={ch.portraitUrl}
                            alt={ch.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <UserCheck className="w-5 h-5 text-zinc-500" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{ch.name}</p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {ch.gender} · {ch.preferredLanguage} · {ch.voiceGender} voice
                        </p>
                        <p className="text-[11px] text-zinc-500 truncate">{ch.outfit}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete character ${ch.name}`}
                      onClick={() => handleDeleteCharacter(ch.id)}
                      className="p-1.5 rounded text-red-300 hover:bg-red-500/10 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedChar && (
            <div className="rounded-2xl border border-white/10 bg-[#12141A] p-5 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    {selectedChar.name} — Production Console
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {selectedChar.ageGroup} · {selectedChar.facialFeatures} · {selectedChar.outfit}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate('studio', {
                      characterId: selectedChar.id,
                      prompt: `${selectedChar.name} standing naturally in ${selectedChar.background}, speaking directly with expressive emotion.`,
                    })
                  }
                  className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Animate in Video Studio</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-zinc-200">
                    01. Render Consistent New Scene (Image)
                  </h4>
                  <textarea
                    rows={3}
                    value={scenePrompt}
                    onChange={(e) => setScenePrompt(e.target.value)}
                    className="w-full rounded-lg bg-[#090A0D] border border-white/10 p-2.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={renderingScene}
                    onClick={handleRenderScene}
                    className="px-4 py-2 rounded-lg border border-white/15 bg-[#090A0D] text-xs font-semibold text-white hover:bg-white/5 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {renderingScene ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    <span>Render Consistent Scene</span>
                  </button>
                  {renderedSceneImg && (
                    <img
                      src={renderedSceneImg.imageUrl}
                      alt={renderedSceneImg.prompt}
                      referrerPolicy="no-referrer"
                      className="w-full rounded-lg border border-white/10"
                    />
                  )}
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                    <span>02. Lip-Synced Talking Avatar (MP4)</span>
                  </h4>
                  <textarea
                    rows={3}
                    value={avatarDialogue}
                    onChange={(e) => setAvatarDialogue(e.target.value)}
                    placeholder={`Enter dialogue in ${selectedChar.preferredLanguage} for ${selectedChar.name} to speak with lip-sync...`}
                    className="w-full rounded-lg bg-[#090A0D] border border-white/10 p-2.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={renderingAvatar}
                    onClick={handleTalkingAvatar}
                    className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {renderingAvatar ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Film className="w-3.5 h-3.5" />
                    )}
                    <span>Generate Talking Avatar MP4</span>
                  </button>
                  {avatarVideo?.videoUrl && (
                    <video
                      src={avatarVideo.videoUrl}
                      controls
                      playsInline
                      className="w-full rounded-lg border border-white/10 bg-black"
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
