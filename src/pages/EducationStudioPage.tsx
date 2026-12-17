import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Film,
  Image as ImageIcon,
  Loader2,
  Send,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute, StudioLanguage, StudioNavigationOptions } from '../types/studio';

interface LocalizedText {
  'en-US': string;
  'hi-IN': string;
  'bn-IN': string;
}

interface AnatomyModuleSpec {
  id: string;
  category: string;
  title: LocalizedText;
  summary: LocalizedText;
  keyStructures: { name: LocalizedText; functionDesc: LocalizedText; regionId: string }[];
  narrationScript: LocalizedText;
  recommendedVideoPrompt: string;
  recommendedImagePrompt: string;
}

interface FertilizationStage {
  step: number;
  dayLabel: string;
  title: LocalizedText;
  description: LocalizedText;
}

interface PregnancyMilestone {
  week: number;
  trimester: 1 | 2 | 3;
  lengthMm: number;
  sizeComparison: string;
  title: LocalizedText;
  developmentNotes: LocalizedText;
}

interface EducationCurriculumResponse {
  curriculum: AnatomyModuleSpec[];
  fertilizationStages: FertilizationStage[];
  pregnancyMilestones: PregnancyMilestone[];
}

interface EducationStudioPageProps {
  onNavigate: (route: AppRoute, options?: StudioNavigationOptions) => void;
}

type EducationTopicTab =
  | 'adult-male-system'
  | 'adult-female-system'
  | 'male-reproductive'
  | 'female-reproductive'
  | 'fertilization'
  | 'menstrual-cycle'
  | 'pregnancy'
  | 'anatomy-3d';

export function EducationStudioPage({ onNavigate }: EducationStudioPageProps) {
  const { firebaseUser, getIdToken, openAuthModal, showToast } = useAuth();
  const [lang, setLang] = useState<StudioLanguage>('en-US');
  const [activeTab, setActiveTab] = useState<EducationTopicTab>('adult-male-system');
  const [data, setData] = useState<EducationCurriculumResponse | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string>('');
  const [fertilizationStep, setFertilizationStep] = useState<number>(1);
  const [cycleDay, setCycleDay] = useState<number>(14);
  const [pregnancyWeek, setPregnancyWeek] = useState<number>(20);
  const [rotationDeg, setRotationDeg] = useState<number>(28);
  const [cutawayLayer, setCutawayLayer] = useState<'skeletal' | 'vascular' | 'reproductive'>('vascular');

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [synthesizingAudio, setSynthesizingAudio] = useState(false);

  const [question, setQuestion] = useState('');
  const [tutorReply, setTutorReply] = useState<{ answer: string; disclaimer: string } | null>(null);
  const [askingTutor, setAskingTutor] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    fetch('/api/education/curriculum')
      .then((r) => (r.ok ? r.json() : null))
      .then((payload) => {
        if (payload) setData(payload);
      })
      .catch(() => {
        // fail gracefully
      });
  }, []);

  // Draw interactive rotatable 3D cutaway canvas when anatomy-3d tab is active
  useEffect(() => {
    if (activeTab !== 'anatomy-3d') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle scientific grid background
    ctx.fillStyle = '#070A10';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const rad = (rotationDeg * Math.PI) / 180;
    const cosX = Math.cos(rad);
    const cx = w / 2;
    const cy = h / 2;

    // 3D Torso & Organ Cutaway Wireframe + Shaded Cores
    const rings = [-110, -75, -40, 0, 40, 80, 115];
    ctx.strokeStyle =
      cutawayLayer === 'skeletal'
        ? '#E2E8F0'
        : cutawayLayer === 'vascular'
        ? '#0EA5E9'
        : '#F59E0B';
    ctx.lineWidth = 1.6;

    rings.forEach((ry, idx) => {
      const baseRx = idx === 1 || idx === 2 ? 96 : idx === 3 ? 72 : idx === 5 ? 88 : 60;
      const rx = Math.max(18, Math.abs(baseRx * Math.max(0.35, Math.abs(cosX))));
      ctx.beginPath();
      ctx.ellipse(cx, cy + ry, rx, 16, 0, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Central spinal / vascular axis rotated in 3D space
    const offset = Math.sin(rad) * 32;
    ctx.strokeStyle = cutawayLayer === 'vascular' ? '#EF4444' : '#94A3B8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - offset * 0.4, cy - 135);
    ctx.bezierCurveTo(cx + offset * 0.6, cy - 50, cx - offset * 0.5, cy + 50, cx + offset * 0.2, cy + 135);
    ctx.stroke();

    // Organ cluster markers
    ctx.fillStyle = cutawayLayer === 'reproductive' ? '#F59E0B' : '#0284C7';
    ctx.beginPath();
    ctx.ellipse(cx + offset * 0.5, cutawayLayer === 'reproductive' ? cy + 78 : cy - 52, 24, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '12px monospace';
    ctx.fillText(`Angle: ${rotationDeg}° · Layer: ${cutawayLayer.toUpperCase()}`, 16, 26);
  }, [activeTab, cutawayLayer, rotationDeg]);

  const activeModule = data?.curriculum.find((m) => m.id === activeTab);

  useEffect(() => {
    if (activeModule?.keyStructures[0]) {
      setSelectedRegion(activeModule.keyStructures[0].regionId);
    }
  }, [activeModule]);

  const activeMilestone =
    data?.pregnancyMilestones.reduce((prev, curr) =>
      Math.abs(curr.week - pregnancyWeek) < Math.abs(prev.week - pregnancyWeek) ? curr : prev
    ) ?? null;

  const cyclePhaseInfo =
    cycleDay <= 5
      ? { phase: 'Menstrual Phase (Days 1–5)', fsh: 'Moderate', lh: 'Low', estrogen: 'Low', progesterone: 'Low' }
      : cycleDay <= 13
      ? { phase: 'Follicular Phase (Days 6–13)', fsh: 'Rising -> Maturing Follicle', lh: 'Baseline', estrogen: 'Rising Peak', progesterone: 'Low' }
      : cycleDay <= 15
      ? { phase: 'Ovulation Peak (Day 14)', fsh: 'Surge', lh: 'Sharp LH Surge (Oocyte Released)', estrogen: 'High', progesterone: 'Rising' }
      : { phase: 'Luteal Phase (Days 16–28)', fsh: 'Low', lh: 'Low', estrogen: 'Secondary Rise', progesterone: 'Peak Endometrial Support' };

  const handlePlayNarration = async (scriptText: string) => {
    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }
    setSynthesizingAudio(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/audio/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: `Biology Narration (${lang})`,
          text: scriptText,
          language: lang,
          gender: 'female',
        }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        error?: string;
        track?: { audioUrl: string };
      };
      if (!res.ok || !out.track) {
        showToast(out.error || 'Could not synthesize narration audio.', 'error');
        return;
      }
      setAudioUrl(out.track.audioUrl);
    } finally {
      setSynthesizingAudio(false);
    }
  };

  const handleAskTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (question.trim().length < 3) return;
    if (!firebaseUser) {
      openAuthModal('login');
      return;
    }
    setAskingTutor(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/education/explain', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          question,
          language: lang,
          topicContext: activeModule?.title[lang] ?? activeTab,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.answer) {
        setTutorReply(out);
      } else {
        showToast(out.error || 'Unable to fetch biology answer.', 'error');
      }
    } finally {
      setAskingTutor(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-sky-400">
            <BookOpen className="w-4 h-4" />
            <span>Biology Student Reference &amp; Interactive Medical Simulation</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Human Anatomy &amp; Reproduction Education Studio
          </h1>
          <p className="text-sm text-zinc-400">
            Medically accurate adult male and female anatomical models, reproductive biology
            systems, ovulation cycle simulator, fertilization steps, and Week 4–40 fetal growth.
          </p>
        </div>

        {/* Language Toggle */}
        <div className="inline-flex p-1 rounded-lg bg-[#12141A] border border-white/10 shrink-0">
          {(
            [
              { id: 'en-US', label: 'English' },
              { id: 'hi-IN', label: 'हिन्दी (Hindi)' },
              { id: 'bn-IN', label: 'বাংলা (Bengali)' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLang(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                lang === item.id
                  ? 'bg-sky-600 text-white font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Topic Selector */}
      <div className="flex flex-wrap gap-2 p-1.5 rounded-xl bg-[#12141A] border border-white/10">
        {(
          [
            { id: 'adult-male-system', label: 'Adult Male Anatomy' },
            { id: 'adult-female-system', label: 'Adult Female Anatomy' },
            { id: 'male-reproductive', label: 'Male Reproductive System' },
            { id: 'female-reproductive', label: 'Female Reproductive System' },
            { id: 'fertilization', label: 'Fertilization Steps' },
            { id: 'menstrual-cycle', label: '28-Day Cycle Simulator' },
            { id: 'pregnancy', label: 'Pregnancy Weeks 4–40' },
            { id: 'anatomy-3d', label: '3D Cutaway Viewer' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeTab === t.id
                ? 'bg-amber-500 text-zinc-950 font-semibold'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-12 text-center">
          <Loader2 className="w-6 h-6 text-sky-400 animate-spin mx-auto" />
          <p className="text-xs text-zinc-400 mt-2">Loading scientific anatomy curriculum...</p>
        </div>
      ) : activeModule ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Interactive Medical SVG Stage */}
          <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#0D111A] p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-white">
                {activeModule.title[lang]}
              </h2>
              <button
                type="button"
                disabled={synthesizingAudio}
                onClick={() => handlePlayNarration(activeModule.narrationScript[lang])}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                {synthesizingAudio ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>Listen in {lang === 'hi-IN' ? 'Hindi' : lang === 'bn-IN' ? 'Bengali' : 'English'}</span>
              </button>
            </div>

            {audioUrl && <audio controls src={audioUrl} className="w-full" />}

            {/* Interactive SVG Clinical Schematic */}
            <div className="rounded-xl bg-[#070A10] border border-white/10 p-4 flex items-center justify-center">
              <svg viewBox="0 0 420 260" className="w-full max-w-lg h-auto" role="img" aria-label={activeModule.title['en-US']}>
                <defs>
                  <radialGradient id="organGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <rect x="0" y="0" width="420" height="260" rx="12" fill="#070A10" />
                {activeModule.id === 'female-reproductive' ? (
                  <>
                    {/* Coronal Uterus, Fallopian Tubes & Ovaries */}
                    <path d="M160 80 C165 130 185 165 210 175 C235 165 255 130 260 80 Q210 65 160 80 Z" fill="#1E293B" stroke="#38BDF8" strokeWidth="2" />
                    <path d="M178 92 C182 128 195 152 210 160 C225 152 238 128 242 92 Q210 82 178 92 Z" fill={selectedRegion === 'uterus-cervix' ? '#F59E0B' : '#334155'} opacity="0.7" />
                    <path d="M160 82 C130 62 95 70 82 95" fill="none" stroke={selectedRegion === 'fallopian-tubes' ? '#F59E0B' : '#38BDF8'} strokeWidth="6" strokeLinecap="round" />
                    <path d="M260 82 C290 62 325 70 338 95" fill="none" stroke={selectedRegion === 'fallopian-tubes' ? '#F59E0B' : '#38BDF8'} strokeWidth="6" strokeLinecap="round" />
                    <ellipse cx="88" cy="112" rx="22" ry="14" fill={selectedRegion === 'ovaries-follicles' ? '#F59E0B' : '#0284C7'} />
                    <ellipse cx="332" cy="112" rx="22" ry="14" fill={selectedRegion === 'ovaries-follicles' ? '#F59E0B' : '#0284C7'} />
                    <rect x="200" y="175" width="20" height="52" rx="6" fill={selectedRegion === 'uterus-cervix' ? '#F59E0B' : '#1E293B'} stroke="#38BDF8" strokeWidth="1.5" />
                    <text x="58" y="142" fill="#E2E8F0" fontSize="11">Ovary</text>
                    <text x="108" y="58" fill="#E2E8F0" fontSize="11">Fallopian Tube</text>
                    <text x="188" y="128" fill="#F8FAFC" fontSize="11" fontWeight="bold">Uterus</text>
                    <text x="232" y="210" fill="#E2E8F0" fontSize="11">Cervix / Canal</text>
                  </>
                ) : activeModule.id === 'male-reproductive' ? (
                  <>
                    {/* Sagittal Clinical Schematic */}
                    <circle cx="195" cy="95" r="34" fill="#1E293B" stroke="#38BDF8" strokeWidth="2" />
                    <text x="167" y="99" fill="#CBD5E1" fontSize="11">Bladder</text>
                    <ellipse cx="195" cy="142" rx="22" ry="15" fill={selectedRegion === 'accessory-glands' ? '#F59E0B' : '#0284C7'} />
                    <text x="226" y="146" fill="#E2E8F0" fontSize="11">Prostate &amp; Seminal Vesicle</text>
                    <path d="M195 148 L145 190" fill="none" stroke="#38BDF8" strokeWidth="5" strokeLinecap="round" />
                    <path d="M210 198 C250 185 265 110 225 128" fill="none" stroke={selectedRegion === 'epididymis-vas' ? '#F59E0B' : '#94A3B8'} strokeWidth="3.5" />
                    <ellipse cx="204" cy="206" rx="18" ry="22" fill={selectedRegion === 'testes-tubules' ? '#F59E0B' : '#0EA5E9'} />
                    <text x="230" y="214" fill="#E2E8F0" fontSize="11">Testis &amp; Epididymis</text>
                  </>
                ) : (
                  <>
                    {/* Adult Whole Body Musculoskeletal + Cardio Layer */}
                    <circle cx="210" cy="40" r="20" fill={selectedRegion === 'cranium-nervous' || selectedRegion === 'endocrine-axis' ? '#F59E0B' : '#1E293B'} stroke="#38BDF8" strokeWidth="2" />
                    <line x1="210" y1="60" x2="210" y2="155" stroke="#94A3B8" strokeWidth="6" strokeLinecap="round" />
                    <ellipse cx="210" cy="96" rx={activeModule.id === 'adult-male-system' ? 48 : 40} ry="32" fill="url(#organGlow)" stroke={selectedRegion === 'thorax-cardio' || selectedRegion === 'thorax-mammary' ? '#F59E0B' : '#38BDF8'} strokeWidth="2" />
                    <ellipse cx="210" cy="155" rx={activeModule.id === 'adult-female-system' ? 44 : 36} ry="18" fill={selectedRegion === 'pelvic-girdle' || selectedRegion === 'muscular-frame' ? '#F59E0B' : '#1E293B'} stroke="#38BDF8" strokeWidth="2" />
                    <line x1="168" y1="74" x2="148" y2="150" stroke="#475569" strokeWidth="6" strokeLinecap="round" />
                    <line x1="252" y1="74" x2="272" y2="150" stroke="#475569" strokeWidth="6" strokeLinecap="round" />
                    <line x1="192" y1="170" x2="184" y2="242" stroke="#475569" strokeWidth="7" strokeLinecap="round" />
                    <line x1="228" y1="170" x2="236" y2="242" stroke="#475569" strokeWidth="7" strokeLinecap="round" />
                    <text x="275" y="44" fill="#CBD5E1" fontSize="11">Cranial / Endocrine</text>
                    <text x="275" y="100" fill="#CBD5E1" fontSize="11">Thorax &amp; Cardio</text>
                    <text x="275" y="160" fill="#CBD5E1" fontSize="11">Pelvic Mechanics</text>
                  </>
                )}
              </svg>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  onNavigate('studio', {
                    style: 'anatomy-3d',
                    prompt: activeModule.recommendedVideoPrompt,
                  })
                }
                className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5"
              >
                <Film className="w-3.5 h-3.5" />
                <span>Generate 3D Anatomy Video</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onNavigate('image-studio', {
                    imageStyle:
                      activeModule.category.includes('reproductive')
                        ? 'reproductive-anatomy'
                        : 'anatomy-medical',
                    prompt: activeModule.recommendedImagePrompt,
                  })
                }
                className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-zinc-200 hover:bg-white/5 inline-flex items-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
                <span>Generate Textbook Plate</span>
              </button>
            </div>
          </div>

          {/* Control & Concept Deck */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
              <p className="text-xs font-semibold text-sky-400">Scientific Summary</p>
              <p className="text-sm text-zinc-200 leading-relaxed">{activeModule.summary[lang]}</p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Interactive Anatomical Structures</h3>
              <div className="space-y-2.5">
                {activeModule.keyStructures.map((st) => (
                  <button
                    key={st.regionId}
                    type="button"
                    onClick={() => setSelectedRegion(st.regionId)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      selectedRegion === st.regionId
                        ? 'bg-sky-500/10 border-sky-500/50'
                        : 'bg-[#090A0D] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <p className="text-xs font-semibold text-white">{st.name[lang]}</p>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      {st.functionDesc[lang]}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'fertilization' ? (
        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold text-white">
              Human Fertilization &amp; Early Blastocyst Timeline
            </h2>
            <div className="flex gap-2">
              {data.fertilizationStages.map((s) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => setFertilizationStep(s.step)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums transition-colors ${
                    fertilizationStep === s.step
                      ? 'bg-amber-500 text-zinc-950 font-semibold'
                      : 'bg-[#090A0D] border border-white/10 text-zinc-300'
                  }`}
                >
                  Stage {s.step} · {s.dayLabel}
                </button>
              ))}
            </div>
          </div>

          {(() => {
            const st =
              data.fertilizationStages.find((x) => x.step === fertilizationStep) ??
              data.fertilizationStages[0];
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="rounded-xl bg-[#070A10] border border-white/10 p-6 flex items-center justify-center">
                  <svg viewBox="0 0 300 180" className="w-full max-w-sm">
                    <rect width="300" height="180" rx="10" fill="#070A10" />
                    <circle cx="150" cy="90" r="52" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.5" />
                    {st.step === 1 && (
                      <>
                        <circle cx="150" cy="90" r="18" fill="#0EA5E9" />
                        <path d="M55 70 L95 82" stroke="#F59E0B" strokeWidth="3" />
                        <circle cx="96" cy="82" r="4" fill="#F59E0B" />
                      </>
                    )}
                    {st.step === 2 && (
                      <>
                        <circle cx="140" cy="90" r="14" fill="#0EA5E9" />
                        <circle cx="162" cy="90" r="10" fill="#F59E0B" />
                      </>
                    )}
                    {st.step === 3 && (
                      <>
                        {[
                          [134, 76],
                          [166, 76],
                          [134, 104],
                          [166, 104],
                          [150, 90],
                        ].map(([x, y], i) => (
                          <circle key={i} cx={x} cy={y} r="13" fill="#0284C7" stroke="#E2E8F0" strokeWidth="1" />
                        ))}
                      </>
                    )}
                    {st.step === 4 && (
                      <>
                        <circle cx="150" cy="90" r="42" fill="none" stroke="#F59E0B" strokeWidth="6" strokeDasharray="6 4" />
                        <circle cx="150" cy="74" r="18" fill="#0EA5E9" />
                      </>
                    )}
                  </svg>
                </div>
                <div className="space-y-4">
                  <p className="text-xs font-mono text-sky-400">{st.dayLabel}</p>
                  <h3 className="font-display text-xl font-bold text-white">{st.title[lang]}</h3>
                  <p className="text-sm text-zinc-300 leading-relaxed">{st.description[lang]}</p>
                  <button
                    type="button"
                    onClick={() => handlePlayNarration(`${st.title[lang]}. ${st.description[lang]}`)}
                    className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500 inline-flex items-center gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Narrate Stage</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      ) : activeTab === 'menstrual-cycle' ? (
        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                28-Day Ovarian &amp; Endometrial Hormone Simulator
              </h2>
              <p className="text-xs text-zinc-400">
                Drag Day 1–28 to observe FSH, LH surge, Estrogen, Progesterone, and uterine lining shifts.
              </p>
            </div>
            <span className="text-sm font-mono font-bold text-amber-400 tabular-nums">
              Cycle Day {cycleDay} / 28
            </span>
          </div>

          <div className="space-y-2">
            <label htmlFor="cycle-day-slider" className="block text-xs font-medium text-zinc-300">
              Cycle Day: <span className="font-mono text-white tabular-nums">{cycleDay}</span>
            </label>
            <input
              id="cycle-day-slider"
              type="range"
              min={1}
              max={28}
              value={cycleDay}
              onChange={(e) => setCycleDay(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>

          <div className="rounded-xl bg-[#070A10] border border-white/10 p-4">
            <svg viewBox="0 0 560 180" className="w-full h-auto">
              <rect width="560" height="180" rx="8" fill="#070A10" />
              {/* LH Surge curve peaking at day 14 */}
              <path
                d="M 20 150 Q 160 148 250 135 L 280 28 L 310 138 Q 420 148 540 150"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="2.5"
              />
              {/* Estrogen */}
              <path
                d="M 20 142 Q 180 140 260 65 Q 320 130 400 95 Q 480 120 540 145"
                fill="none"
                stroke="#0EA5E9"
                strokeWidth="2.5"
              />
              {/* Progesterone */}
              <path
                d="M 20 156 L 280 154 Q 390 48 470 72 L 540 152"
                fill="none"
                stroke="#10B981"
                strokeWidth="2.5"
              />
              {/* Active Day Marker */}
              <line
                x1={20 + ((cycleDay - 1) / 27) * 520}
                y1={12}
                x2={20 + ((cycleDay - 1) / 27) * 520}
                y2={168}
                stroke="#FFFFFF"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
              <text x="20" y="24" fill="#F59E0B" fontSize="11">LH Surge</text>
              <text x="90" y="24" fill="#0EA5E9" fontSize="11">Estrogen</text>
              <text x="160" y="24" fill="#10B981" fontSize="11">Progesterone</text>
            </svg>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 rounded-lg bg-[#090A0D] border border-white/10">
              <p className="text-zinc-400">Active Phase</p>
              <p className="font-semibold text-white mt-1">{cyclePhaseInfo.phase}</p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#090A0D] border border-white/10">
              <p className="text-zinc-400">LH / FSH Signal</p>
              <p className="font-semibold text-amber-400 mt-1">{cyclePhaseInfo.lh}</p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#090A0D] border border-white/10">
              <p className="text-zinc-400">Estrogen Level</p>
              <p className="font-semibold text-sky-400 mt-1">{cyclePhaseInfo.estrogen}</p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#090A0D] border border-white/10">
              <p className="text-zinc-400">Progesterone Support</p>
              <p className="font-semibold text-emerald-400 mt-1">{cyclePhaseInfo.progesterone}</p>
            </div>
          </div>
        </div>
      ) : activeTab === 'pregnancy' ? (
        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-white">
              Pregnancy &amp; Fetal Development (Weeks 4–40)
            </h2>
            <span className="font-mono text-sm font-bold text-amber-400 tabular-nums">
              Gestational Week {pregnancyWeek} · Trimester {activeMilestone?.trimester ?? 2}
            </span>
          </div>

          <div className="space-y-2">
            <label htmlFor="preg-slider" className="block text-xs font-medium text-zinc-300">
              Gestational Age: <span className="font-mono text-white tabular-nums">{pregnancyWeek} weeks</span>
            </label>
            <input
              id="preg-slider"
              type="range"
              min={4}
              max={40}
              step={2}
              value={pregnancyWeek}
              onChange={(e) => setPregnancyWeek(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>

          {activeMilestone && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
              <div className="rounded-xl bg-[#070A10] border border-white/10 p-6 flex flex-col items-center justify-center space-y-3">
                <svg viewBox="0 0 220 220" className="w-48 h-48">
                  <circle cx="110" cy="110" r="88" fill="#0F172A" stroke="#38BDF8" strokeWidth="2" />
                  <circle
                    cx="110"
                    cy="110"
                    r={Math.max(10, Math.min(72, (pregnancyWeek / 40) * 68))}
                    fill="#F59E0B"
                    opacity="0.85"
                  />
                </svg>
                <p className="text-xs font-mono text-zinc-400 tabular-nums">
                  Est. Fetal Size: {activeMilestone.sizeComparison}
                </p>
              </div>
              <div className="space-y-4">
                <h3 className="font-display text-lg font-bold text-white">
                  {activeMilestone.title[lang]}
                </h3>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {activeMilestone.developmentNotes[lang]}
                </p>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      handlePlayNarration(
                        `${activeMilestone.title[lang]}. ${activeMilestone.developmentNotes[lang]}`
                      )
                    }
                    className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Narrate Week {pregnancyWeek}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('studio', {
                        style: 'pregnancy-fetal',
                        prompt: `3D medical textbook animation of gestational week ${pregnancyWeek} fetal development inside uterus showing placenta and natural embryonic anatomy.`,
                      })
                    }
                    className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>Animate Week {pregnancyWeek} Video</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* 3D Canvas Anatomy Viewer */
        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                3D Anatomy Visualization Viewport
              </h2>
              <p className="text-xs text-zinc-400">
                Rotate the anatomical projection and switch layered body systems in real time.
              </p>
            </div>
            <div className="flex gap-2">
              {(['skeletal', 'vascular', 'reproductive'] as const).map((layer) => (
                <button
                  key={layer}
                  type="button"
                  onClick={() => setCutawayLayer(layer)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize ${
                    cutawayLayer === layer
                      ? 'bg-sky-600 text-white font-semibold'
                      : 'bg-[#090A0D] border border-white/10 text-zinc-300'
                  }`}
                >
                  {layer} Layer
                </button>
              ))}
            </div>
          </div>

          <canvas
            ref={canvasRef}
            width={720}
            height={340}
            className="w-full rounded-xl border border-white/10 bg-[#070A10]"
          />

          <div className="space-y-2">
            <label htmlFor="orbit-angle" className="block text-xs font-medium text-zinc-300">
              3D Orbit Angle: <span className="font-mono text-amber-400 tabular-nums">{rotationDeg}°</span>
            </label>
            <input
              id="orbit-angle"
              type="range"
              min={0}
              max={360}
              value={rotationDeg}
              onChange={(e) => setRotationDeg(Number(e.target.value))}
              className="w-full accent-amber-500"
            />
          </div>
        </div>
      )}

      {/* Trilingual AI Biology Tutor */}
      <section className="rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-white">
            Ask the Trilingual Biology Tutor
          </h2>
          <p className="text-xs text-zinc-400">
            Ask scientific anatomy, reproduction, endocrine hormone, or embryonic development
            questions in English, Hindi, or Bengali.
          </p>
        </div>

        <form onSubmit={handleAskTutor} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. How do FSH and LH trigger ovulation? / प्रजनन प्रणाली में एंडोमेट्रियम की भूमिका क्या है?"
            className="flex-1 rounded-lg bg-[#090A0D] border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            disabled={askingTutor}
            className="px-5 py-2.5 rounded-lg bg-sky-600 text-white font-semibold text-sm hover:bg-sky-500 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {askingTutor ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>Ask Biology Question</span>
          </button>
        </form>

        {tutorReply && (
          <div className="rounded-xl bg-[#090A0D] border border-white/10 p-4 space-y-2">
            <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {tutorReply.answer}
            </p>
            <p className="text-[11px] text-zinc-500">{tutorReply.disclaimer}</p>
          </div>
        )}
      </section>
    </div>
  );
}
