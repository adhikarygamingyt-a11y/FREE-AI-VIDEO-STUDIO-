import { useState } from 'react';
import { Bell, ChevronDown, LogOut, Menu, Shield, User, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute } from '../types/studio';
import { OWNER_STATUS_BADGE } from '../utils/studioLogic';

interface NavbarProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export function Navbar({ activeRoute, onNavigate }: NavbarProps) {
  const {
    firebaseUser,
    userRecord,
    credits,
    isAdmin,
    isOwner,
    notifications,
    markNotificationsRead,
    openAuthModal,
    logout,
  } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  // Top bar strictly 3 zones with concise 1-2 word links
  const primaryNav: { route: AppRoute; label: string }[] = [
    { route: 'studio', label: 'Video Studio' },
    { route: 'image-studio', label: 'Images' },
    { route: 'audio-studio', label: 'Audio' },
    { route: 'education-studio', label: 'Biology' },
    { route: 'creations', label: 'Creations' },
  ];

  const studioToolsMenu: { route: AppRoute; label: string }[] = [
    { route: 'image-to-video', label: 'Image-to-Video' },
    { route: 'video-to-video', label: 'Video-to-Video' },
    { route: 'character-studio', label: 'Character Studio' },
    { route: 'video-editor', label: 'Video Editor' },
    { route: 'models', label: 'AI Models' },
    { route: 'free-plan', label: 'Free Plan' },
  ];

  const handleGo = (route: AppRoute) => {
    setMobileOpen(false);
    setAccountOpen(false);
    setNotifOpen(false);
    setMoreOpen(false);
    onNavigate(route);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#090A0D]/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            handleGo('home');
          }}
          className="font-display text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          FREE AI VIDEO STUDIO
        </a>

        {/* Zone 2: Concise single-line nav links + Tools dropdown */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 text-sm font-medium text-zinc-400"
        >
          {primaryNav.map((item) => (
            <button
              key={item.route}
              type="button"
              onClick={() => handleGo(item.route)}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 ${
                activeRoute === item.route
                  ? 'text-white border-amber-500'
                  : 'border-transparent hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMoreOpen((o) => !o);
                setAccountOpen(false);
                setNotifOpen(false);
              }}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 border-b-2 inline-flex items-center gap-1 ${
                studioToolsMenu.some((t) => t.route === activeRoute)
                  ? 'text-white border-amber-500'
                  : 'border-transparent hover:text-white'
              }`}
            >
              <span>Tools</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {moreOpen && (
              <div className="absolute left-0 top-full mt-2 w-52 rounded-xl bg-[#12141A] border border-white/10 shadow-2xl p-1.5 z-50">
                {studioToolsMenu.map((t) => (
                  <button
                    key={t.route}
                    type="button"
                    onClick={() => handleGo(t.route)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors ${
                      activeRoute === t.route
                        ? 'bg-amber-500 text-zinc-950 font-semibold'
                        : 'text-zinc-200 hover:bg-white/5'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                {isAdmin && (
                  <>
                    <div className="my-1 border-t border-white/10" />
                    <button
                      type="button"
                      onClick={() => handleGo('admin')}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-amber-300 hover:bg-white/5 inline-flex items-center gap-1.5"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>Admin Console</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Primary action / authenticated account menu */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {firebaseUser ? (
            <div className="relative flex items-center gap-2">
              {notifications.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Studio notifications"
                    onClick={() => {
                      setNotifOpen((o) => !o);
                      setAccountOpen(false);
                      setMoreOpen(false);
                      if (unreadCount > 0) void markNotificationsRead();
                    }}
                    className="p-2 rounded-lg border border-white/10 bg-[#12141A] text-zinc-300 hover:text-white transition-colors relative"
                  >
                    <Bell className="w-4 h-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded bg-amber-500 text-[10px] font-bold text-zinc-950 flex items-center justify-center tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 rounded-xl bg-[#12141A] border border-white/10 shadow-2xl p-3 space-y-2 z-50">
                      <div className="flex items-center justify-between px-1 pb-1 border-b border-white/10">
                        <span className="text-xs font-semibold text-white">Notifications</span>
                        <span className="text-[11px] text-zinc-400 tabular-nums">
                          {notifications.length} recent
                        </span>
                      </div>
                      <div className="max-h-72 overflow-y-auto space-y-1.5">
                        {notifications.map((n) => (
                          <div key={n.id} className="p-2 rounded-lg bg-[#090A0D] border border-white/5">
                            <p className="text-xs font-medium text-zinc-100">{n.title}</p>
                            <p className="text-[11px] text-zinc-400 mt-0.5">{n.message}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setAccountOpen((o) => !o);
                  setNotifOpen(false);
                  setMoreOpen(false);
                }}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#12141A] border border-white/10 hover:border-white/25 text-xs sm:text-sm text-white transition-colors whitespace-nowrap shrink-0"
              >
                <span className="font-mono text-amber-400 tabular-nums">
                  {isOwner
                    ? 'OWNER — UNLIMITED'
                    : isAdmin
                    ? 'Admin · Unlimited'
                    : `${credits?.balance ?? 0} cr`}
                </span>
                <span aria-hidden="true" className="hidden sm:inline text-zinc-600">
                  ·
                </span>
                <span className="hidden sm:inline max-w-[120px] truncate font-medium">
                  {userRecord?.displayName || firebaseUser.displayName || 'Account'}
                </span>
              </button>

              {accountOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 rounded-xl bg-[#12141A] border border-white/10 shadow-2xl p-1.5 z-50">
                  {isOwner && (
                    <div className="px-3 py-2 mb-1 rounded-lg bg-amber-500/10 border border-amber-500/25">
                      <p className="text-[10px] font-mono font-semibold text-amber-300 tracking-wide">
                        {OWNER_STATUS_BADGE}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {firebaseUser.email}
                      </p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handleGo('profile')}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/5 flex items-center gap-2"
                  >
                    <User className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Profile &amp; Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGo('creations')}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/5 flex items-center gap-2"
                  >
                    <span>
                      {isOwner
                        ? `My Creations (${OWNER_STATUS_BADGE})`
                        : isAdmin
                        ? 'My Creations (Unlimited)'
                        : `My Creations (${credits?.dailyRemaining ?? 0} daily left)`}
                    </span>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleGo('admin')}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-amber-300 hover:bg-white/5 flex items-center gap-2"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>Admin Dashboard</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      void logout();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-red-300 hover:bg-red-500/10 flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs sm:text-sm hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((o) => !o)}
            className="lg:hidden p-2 rounded-lg border border-white/10 text-zinc-300 hover:text-white"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#0D0F14] px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-2">
            {[...primaryNav, ...studioToolsMenu].map((item) => (
              <button
                key={item.route}
                type="button"
                onClick={() => handleGo(item.route)}
                className={`px-3 py-2.5 rounded-lg text-left text-xs font-medium transition-colors whitespace-nowrap truncate ${
                  activeRoute === item.route
                    ? 'bg-amber-500 text-zinc-950 font-semibold'
                    : 'bg-[#151821] text-zinc-200 hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
            {isAdmin && (
              <button
                type="button"
                onClick={() => handleGo('admin')}
                className="px-3 py-2.5 rounded-lg text-left text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 col-span-2"
              >
                Admin Dashboard
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
