import React, { useState } from 'react';
import { CheckCircle2, Mail, Send } from 'lucide-react';
import { DeveloperBranding } from '../components/DeveloperBranding';
import { useAuth } from '../contexts/AuthContext';

export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10">
      <div className="space-y-3">
        <p className="text-xs font-medium text-amber-400">About the Platform</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
          Open-Source &amp; Free-Tier AI Video Engineering
        </h1>
        <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
          FREE AI VIDEO STUDIO was built to remove paywalls around creative AI video experimentation
          while staying completely honest about compute reality. Instead of hiding behind fake demos
          or deceptive upscaling labels, every model adapter reports real native capabilities,
          provider configuration state, and transparent daily free quotas.
        </p>
      </div>

      <DeveloperBranding variant="about" forceShow />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-6 space-y-2">
          <h2 className="font-display text-lg font-semibold text-white">
            100% Free Open-Source Fallback Architecture
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            A unified free-only adapter registry connects LTX-Video, Wan 2.1, CogVideoX-5B, and
            HunyuanVideo across Hugging Face ZeroGPU Spaces, free HF_TOKEN Inference, and
            self-hosted Colab/Kaggle GPUs. Billing-required providers like Google Veo remain
            permanently disabled.
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-6 space-y-2">
          <h2 className="font-display text-lg font-semibold text-white">
            Asynchronous Queue &amp; Credit Safety
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Credits are reserved server-side prior to inference, deducted strictly after a real
            MP4 video is produced, and automatically restored whenever upstream free providers are
            at capacity.
          </p>
        </div>
      </div>
    </div>
  );
}

export function ContactPage() {
  const { firebaseUser, showToast } = useAuth();
  const [name, setName] = useState(firebaseUser?.displayName || '');
  const [email, setEmail] = useState(firebaseUser?.email || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !email.includes('@') || subject.trim().length < 2 || message.trim().length < 5) {
      setError('Please complete all fields with a valid email and message (5+ characters).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, subject, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to send message.');
        return;
      }
      setSubmitted(true);
      setSubject('');
      setMessage('');
      showToast('Inquiry received by studio administrators.', 'success');
    } catch {
      setError('Network error sending inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="space-y-2">
        <p className="text-xs font-medium text-amber-400">Contact Us</p>
        <h1 className="font-display text-3xl font-bold text-white">Reach Studio Support</h1>
        <p className="text-sm text-zinc-400">
          Questions about model integrations, GPU node sponsorship, or account quotas? Send a
          message directly to the studio administrator queue.
        </p>
      </div>

      {submitted ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-300 font-semibold text-base">
            <CheckCircle2 className="w-5 h-5" />
            <span>Message Submitted</span>
          </div>
          <p className="text-sm text-zinc-300">
            Thank you for reaching out. Administrators can review your inquiry inside the Admin
            Dashboard.
          </p>
          <button
            type="button"
            onClick={() => setSubmitted(false)}
            className="px-4 py-2 rounded-lg bg-white/10 text-xs font-medium text-white hover:bg-white/15"
          >
            Send Another Message
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-4"
          noValidate
        >
          {error && (
            <p className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {error}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Name
              </label>
              <input
                id="contact-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label htmlFor="contact-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Email
              </label>
              <input
                id="contact-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>
          <div>
            <label htmlFor="contact-subject" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Subject
            </label>
            <input
              id="contact-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label htmlFor="contact-message" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Message
            </label>
            <textarea
              id="contact-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 inline-flex items-center gap-2 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'Sending...' : 'Send Message'}</span>
          </button>
        </form>
      )}

      <div className="flex items-center gap-2 text-xs text-zinc-500">
        <Mail className="w-4 h-4" />
        <span>All inquiries are stored securely with strict administrator-only read rules.</span>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6">
      <h1 className="font-display text-3xl font-bold text-white">Privacy Policy</h1>
      <div className="space-y-4 text-sm text-zinc-300 leading-relaxed">
        <p>
          FREE AI VIDEO STUDIO collects only the account information required for Firebase
          Authentication (name, email address, and unique user identifier), credit ledger accounting,
          and your submitted prompts or uploaded reference images.
        </p>
        <p>
          Generated MP4 files and Image-to-Video uploads are scoped strictly to the authenticated
          owner and accessible only via verified stream tokens or owner sessions. You may delete any
          of your generated videos at any time from My Creations.
        </p>
        <p>
          API keys and inference credentials reside exclusively on the backend server and are never
          transmitted to client browsers.
        </p>
      </div>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6">
      <h1 className="font-display text-3xl font-bold text-white">Terms and Conditions</h1>
      <div className="space-y-4 text-sm text-zinc-300 leading-relaxed">
        <p>
          FREE AI VIDEO STUDIO provides access to open-source and third-party AI video generation
          models on an as-available basis governed by daily free credit quotas and upstream API
          availability.
        </p>
        <p>
          Users agree not to submit unlawful, non-consensual, or abusive content, and not to attempt
          automated scraping, rate-limit evasion, or credit manipulation. Violating accounts may be
          suspended or banned by studio administrators.
        </p>
        <p>
          Credits reserved for failed or cancelled generations are automatically returned to the
          user&apos;s balance.
        </p>
      </div>
    </div>
  );
}
