import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import type {
  AiCharacterRecord,
  AiModelConfig,
  AppNotification,
  AudioTrackRecord,
  CreditTransactionRecord,
  GeneratedImageRecord,
  GenerationLogRecord,
  GenerationQueueRecord,
  ModelProviderConfig,
  SystemSettings,
  UserCredits,
  UserRecord,
  VideoGenerationRecord,
} from '../types/studio';

import {
  DEFAULT_DURATION_CREDIT_TIERS,
  DURATION_PRESETS_SECONDS,
  MAX_VIDEO_DURATION_SECONDS,
} from '../utils/studioLogic';

interface CatalogState {
  models: AiModelConfig[];
  providers: ModelProviderConfig[];
  settings: SystemSettings;
}

interface AuthContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  userRecord: UserRecord | null;
  credits: UserCredits | null;
  isAdmin: boolean;
  isOwner: boolean;
  generations: VideoGenerationRecord[];
  images: GeneratedImageRecord[];
  audioTracks: AudioTrackRecord[];
  characters: AiCharacterRecord[];
  queue: GenerationQueueRecord[];
  logs: GenerationLogRecord[];
  transactions: CreditTransactionRecord[];
  notifications: AppNotification[];
  catalog: CatalogState;
  catalogLoaded: boolean;
  authModalOpen: boolean;
  openAuthModal: (initialTab?: 'login' | 'register' | 'reset') => void;
  closeAuthModal: () => void;
  authModalTab: 'login' | 'register' | 'reset';
  setAuthModalTab: (tab: 'login' | 'register' | 'reset') => void;
  getIdToken: () => Promise<string>;
  signInWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  markNotificationsRead: () => Promise<void>;
  requestPushPermission: () => Promise<NotificationPermission | 'unsupported'>;
  toastMessage: { id: string; text: string; tone: 'info' | 'success' | 'error' } | null;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

const DEFAULT_SETTINGS: SystemSettings = {
  id: 'global',
  newUserFreeCredits: 10,
  dailyLoginBonusCredits: 5,
  cost720p: 2,
  cost1080p: 5,
  maxDailyGenerations: 10,
  maxVideoDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
  maxLongVideoDurationSeconds: MAX_VIDEO_DURATION_SECONDS,
  enabledDurationPresets: [...DURATION_PRESETS_SECONDS],
  durationCreditTiers: DEFAULT_DURATION_CREDIT_TIERS.map((t) => ({ ...t })),
  modelCreditSurcharges: {},
  maintenanceMode: false,
  freeOnlyMode: true,
  developerBrandingEnabled: true,
  developerBrandingStyle: 'gradient',
  updatedAt: new Date().toISOString(),
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userRecord, setUserRecord] = useState<UserRecord | null>(null);
  const [credits, setCredits] = useState<UserCredits | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [generations, setGenerations] = useState<VideoGenerationRecord[]>([]);
  const [images, setImages] = useState<GeneratedImageRecord[]>([]);
  const [audioTracks, setAudioTracks] = useState<AudioTrackRecord[]>([]);
  const [characters, setCharacters] = useState<AiCharacterRecord[]>([]);
  const [queue, setQueue] = useState<GenerationQueueRecord[]>([]);
  const [logs, setLogs] = useState<GenerationLogRecord[]>([]);
  const [transactions, setTransactions] = useState<CreditTransactionRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [catalog, setCatalog] = useState<CatalogState>({
    models: [],
    providers: [],
    settings: DEFAULT_SETTINGS,
  });
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register' | 'reset'>('login');
  const [toastMessage, setToastMessage] = useState<{
    id: string;
    text: string;
    tone: 'info' | 'success' | 'error';
  } | null>(null);

  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = String(Date.now());
    setToastMessage({ id, text, tone });
    setTimeout(() => {
      setToastMessage((prev) => (prev?.id === id ? null : prev));
    }, 5000);
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/catalog');
      if (!res.ok) return;
      const data = (await res.json()) as CatalogState;
      setCatalog(data);
      setCatalogLoaded(true);
    } catch {
      // keep existing catalog state
    }
  }, []);

  const getIdToken = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) throw new Error('Please sign in first.');
    return current.getIdToken();
  }, []);

  const syncUserToFirestore = useCallback(async (user: User, displayName: string) => {
    const userRef = doc(db, 'users', user.uid);
    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          email: user.email ?? '',
          displayName: displayName.slice(0, 80) || 'Studio Creator',
          ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 512) } : {}),
          role: 'user',
          accountStatus: 'active',
          notificationsEnabled: true,
          preferredStyle: 'realistic-cinematic',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // non-fatal Firestore mirror when rules or offline cache block client write
    }
  }, []);

  const refreshDashboard = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    try {
      const token = await current.getIdToken();
      const res = await fetch('/api/user/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const raw = await res.text();
      const data = raw ? JSON.parse(raw) : {};
      if (data.user) setUserRecord(data.user);
      if (data.credits) setCredits(data.credits);
      if (typeof data.isAdmin === 'boolean') setIsAdmin(data.isAdmin);
      if (typeof data.isOwner === 'boolean') setIsOwner(data.isOwner);
      setGenerations(Array.isArray(data.generations) ? data.generations : []);
      setImages(Array.isArray(data.images) ? data.images : []);
      setAudioTracks(Array.isArray(data.audioTracks) ? data.audioTracks : []);
      setCharacters(Array.isArray(data.characters) ? data.characters : []);
      setQueue(Array.isArray(data.queue) ? data.queue : []);
      setLogs(Array.isArray(data.logs) ? data.logs : []);
      setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
      const nextNotifs: AppNotification[] = Array.isArray(data.notifications) ? data.notifications : [];
      setNotifications((prev) => {
        if (
          prev.length > 0 &&
          nextNotifs.length > 0 &&
          nextNotifs[0].id !== prev[0].id &&
          !nextNotifs[0].read &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification(nextNotifs[0].title, { body: nextNotifs[0].message });
          } catch {
            // ignore push display errors
          }
        }
        return nextNotifs;
      });
    } catch {
      // ignore transient network poll failures
    }
  }, []);

  const syncBackendSession = useCallback(
    async (user: User, attempt = 0) => {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/auth/session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          if (res.status === 403) {
            showToast(err.error || 'Account restricted.', 'error');
            await signOut(auth);
            return;
          }
          if (res.status >= 500 && attempt < 2) {
            setTimeout(() => {
              if (auth.currentUser?.uid === user.uid) {
                void syncBackendSession(user, attempt + 1);
              }
            }, 1200);
          }
          return;
        }
        const raw = await res.text();
        const data = raw ? JSON.parse(raw) : {};
        setUserRecord(data.user ?? null);
        setCredits(data.credits ?? null);
        setIsAdmin(Boolean(data.isAdmin));
        setIsOwner(Boolean(data.isOwner));
        if (data.bonusAwarded > 0) {
          showToast(
            data.isNewUser
              ? `Welcome! ${data.bonusAwarded} free credits added to your account.`
              : `Daily login bonus: +${data.bonusAwarded} free credits!`,
            'success'
          );
        }
        await syncUserToFirestore(user, data.user?.displayName || user.displayName || 'Creator');
        await refreshDashboard();
      } catch {
        if (attempt < 2) {
          setTimeout(() => {
            if (auth.currentUser?.uid === user.uid) {
              void syncBackendSession(user, attempt + 1);
            }
          }, 1200);
        }
      }
    },
    [refreshDashboard, showToast, syncUserToFirestore]
  );

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void syncBackendSession(user);
      } else {
        setUserRecord(null);
        setCredits(null);
        setIsAdmin(false);
        setIsOwner(false);
        setGenerations([]);
        setImages([]);
        setAudioTracks([]);
        setCharacters([]);
        setQueue([]);
        setLogs([]);
        setTransactions([]);
        setNotifications([]);
      }
    });
    return unsub;
  }, [syncBackendSession]);

  // Safeguard against screenshot race: if signed in yet credits stayed null, recover session automatically
  useEffect(() => {
    if (!authReady || !firebaseUser || credits !== null) return;
    const timer = setTimeout(() => {
      if (auth.currentUser?.uid === firebaseUser.uid) {
        void syncBackendSession(firebaseUser);
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [authReady, firebaseUser, credits, syncBackendSession]);

  // Poll dashboard only while user has queued or processing jobs
  useEffect(() => {
    if (!firebaseUser || queue.length === 0) return;
    const interval = setInterval(() => {
      void refreshDashboard();
    }, 3000);
    return () => clearInterval(interval);
  }, [firebaseUser, queue.length, refreshDashboard]);

  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, googleProvider);
    if (result.user) {
      setAuthModalOpen(false);
      await syncBackendSession(result.user);
    }
  }, [syncBackendSession]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (cred.user) {
        setAuthModalOpen(false);
        await syncBackendSession(cred.user);
      }
    },
    [syncBackendSession]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (cred.user) {
        await updateProfile(cred.user, { displayName: name.trim() });
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // verification email optional in dev
        }
        setAuthModalOpen(false);
        await syncBackendSession(cred.user);
      }
    },
    [syncBackendSession]
  );

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    showToast('Signed out of FREE AI VIDEO STUDIO.', 'info');
  }, [showToast]);

  const markNotificationsRead = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const token = await auth.currentUser.getIdToken();
      await fetch('/api/notifications/read', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // ignore
    }
  }, []);

  const requestPushPermission = useCallback(async (): Promise<NotificationPermission | 'unsupported'> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    const permission = await Notification.requestPermission();
    return permission;
  }, []);

  const openAuthModal = useCallback((initialTab: 'login' | 'register' | 'reset' = 'login') => {
    setAuthModalTab(initialTab);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        authReady,
        userRecord,
        credits,
        isAdmin,
        isOwner,
        generations,
        images,
        audioTracks,
        characters,
        queue,
        logs,
        transactions,
        notifications,
        catalog,
        catalogLoaded,
        authModalOpen,
        openAuthModal,
        closeAuthModal,
        authModalTab,
        setAuthModalTab,
        getIdToken,
        signInWithGoogle,
        loginWithEmail,
        registerWithEmail,
        resetPassword,
        logout,
        refreshCatalog,
        refreshDashboard,
        markNotificationsRead,
        requestPushPermission,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
