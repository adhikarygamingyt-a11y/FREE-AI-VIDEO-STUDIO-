import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, KeyRound, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { CinematicStyleId } from '../types/studio';
import { OWNER_STATUS_BADGE, VIDEO_STYLES } from '../utils/studioLogic';

export function ProfilePage() {
  const {
    firebaseUser,
    isAdmin,
    isOwner,
    userRecord,
    credits,
    openAuthModal,
    getIdToken,
    refreshDashboard,
    resetPassword,
    requestPushPermission,
    showToast,
  } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [preferredStyle, setPreferredStyle] = useState<CinematicStyleId>('realistic-cinematic');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pushStatus, setPushStatus] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    if (userRecord) {
      setDisplayName(userRecord.displayName);
      setPreferredStyle(userRecord.preferredStyle || 'realistic-cinematic');
      setNotificationsEnabled(userRecord.notificationsEnabled);
    }
  }, [userRecord]);

  if (!firebaseUser) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <User className="w-10 h-10 text-amber-400 mx-auto" />
        <h1 className="font-display text-3xl font-bold text-white">User Profile &amp; Settings</h1>
        <p className="text-sm text-zinc-400">
          Sign in to manage your account profile, preferred cinematic style, notifications, and
          password settings.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-6 py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400"
        >
          Sign In
        </button>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/user/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ displayName, preferredStyle, notificationsEnabled }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Failed to save profile.', 'error');
        return;
      }
      await refreshDashboard();
      showToast('Profile settings saved.', 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleEnableBrowserPush = async () => {
    const perm = await requestPushPermission();
    setPushStatus(perm);
    if (perm === 'granted') {
      showToast('Browser notifications enabled for video completion alerts.', 'success');
    } else if (perm === 'denied') {
      showToast('Browser notifications are blocked in browser site settings.', 'error');
    }
  };

  const handleResetPassword = async () => {
    if (!firebaseUser.email) return;
    try {
      await resetPassword(firebaseUser.email);
      showToast(`Password reset email sent to ${firebaseUser.email}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send reset email.', 'error');
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="space-y-1.5 border-b border-white/10 pb-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Profile &amp; Account Settings
          </h1>
          {isOwner && (
            <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/35 text-[11px] font-mono font-semibold text-amber-300">
              {OWNER_STATUS_BADGE}
            </span>
          )}
        </div>
        <p className="text-sm text-zinc-400">
          Signed in as <span className="text-zinc-200">{firebaseUser.email}</span> · Account status:{' '}
          <span className="text-emerald-400 capitalize">
            {userRecord?.accountStatus ?? 'active'}
          </span>
        </p>
      </div>

      {/* Credit Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4">
          <p className="text-xs text-zinc-400">{isOwner || isAdmin ? 'Owner Plan' : 'Credit Balance'}</p>
          <p className="font-display text-2xl font-bold text-amber-400 tabular-nums">
            {isOwner || isAdmin ? 'Unlimited' : credits?.balance ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4">
          <p className="text-xs text-zinc-400">
            {isOwner || isAdmin ? 'Cost Per Video' : 'Total Earned'}
          </p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {isOwner || isAdmin ? '0 cr' : credits?.totalEarned ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4">
          <p className="text-xs text-zinc-400">Total Spent</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {credits?.totalSpent ?? 0}
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-5"
      >
        <div>
          <label htmlFor="profile-name" className="block text-xs font-semibold text-zinc-200 mb-1.5">
            Display Name
          </label>
          <input
            id="profile-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
          />
        </div>

        <div>
          <label htmlFor="profile-style" className="block text-xs font-semibold text-zinc-200 mb-1.5">
            Default Cinematic Style
          </label>
          <select
            id="profile-style"
            value={preferredStyle}
            onChange={(e) => setPreferredStyle(e.target.value as CinematicStyleId)}
            className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
          >
            {VIDEO_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={notificationsEnabled}
            onChange={(e) => setNotificationsEnabled(e.target.checked)}
            className="w-4 h-4 accent-amber-500"
          />
          <span className="text-sm text-zinc-200">
            Enable generation status &amp; daily credit reset notifications
          </span>
        </label>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-white/10">
          <button
            type="button"
            onClick={handleEnableBrowserPush}
            className="px-4 py-2 rounded-lg border border-white/15 text-xs text-zinc-200 hover:bg-white/5 inline-flex items-center gap-2"
          >
            {pushStatus === 'granted' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Bell className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>
              {pushStatus === 'granted'
                ? 'Browser Push Alerts Active'
                : 'Enable Browser Push Alerts'}
            </span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-white/10 bg-[#12141A] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-white">Password &amp; Security</h2>
          <p className="text-xs text-zinc-400">
            Send a Firebase Authentication password reset email if you sign in with email/password.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetPassword}
          className="px-4 py-2 rounded-lg border border-white/15 text-xs font-medium text-zinc-200 hover:bg-white/5 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>Send Password Reset</span>
        </button>
      </div>
    </div>
  );
}
