import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { onIdTokenChanged, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { auth } from './firebase';
import { ApiError, getProfile, type Profile } from './users';

type ProfileSummary = { uid: string; avatar: string; username: string };
type ProfileResult = {
  uid: string;
  status: 'complete' | 'missing' | 'error';
  summary: ProfileSummary | null;
};
type AuthState = {
  user: User | null;
  loading: boolean;
  signingOut: boolean;
  finishSignOut: () => void;
  profileSummary: ProfileSummary | null;
  profileStatus: ProfileResult['status'] | 'loading';
  setProfileSummary: (profile: Profile) => void;
  retryProfile: () => void;
  getIdToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
};
const AuthContext = createContext<AuthState | null>(null);

function resolveProfile({ uid, avatar, username, perfilCompleto }: Profile): ProfileResult {
  return {
    uid,
    status: perfilCompleto && Boolean(username?.trim()) ? 'complete' : 'missing',
    summary: { uid, avatar, username },
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(auth));
  const [signingOut, setSigningOut] = useState(false);
  const finishSignOut = useCallback(() => setSigningOut(false), []);
  const [profile, setProfile] = useState<ProfileResult | null>(null);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const sessionUid = useRef<string | undefined>(undefined);
  const profileRequest = useRef<symbol | null>(null);
  const updateSession = useCallback((nextUser: User | null) => {
    if (sessionUid.current !== nextUser?.uid) {
      sessionUid.current = nextUser?.uid;
      profileRequest.current = null;
      setProfile(null);
      if (nextUser) finishSignOut();
    }
    setUser(nextUser);
    setLoading(false);
  }, [finishSignOut]);
  useEffect(() => {
    if (!auth) return;
    return onIdTokenChanged(auth, updateSession, () => updateSession(null));
  }, [updateSession]);

  const uid = user?.uid;
  useEffect(() => {
    if (!auth || !uid) return;
    const session = auth;
    const request = Symbol();
    profileRequest.current = request;
    const isCurrent = () => profileRequest.current === request && session.currentUser?.uid === uid;
    getProfile().then((current) => {
      if (isCurrent()) setProfile(resolveProfile(current));
    }).catch(async (error: unknown) => {
      if (!isCurrent()) return;
      if (error instanceof ApiError && error.status === 401) {
        try {
          await signOut(session);
          return;
        } catch {
          if (!isCurrent()) return;
        }
      }
      const status = error instanceof ApiError && error.detail.codigo === 'PERFIL_NO_ENCONTRADO' ? 'missing' : 'error';
      setProfile({ uid, status, summary: null });
    });
    return () => {
      if (profileRequest.current === request) profileRequest.current = null;
    };
  }, [uid, profileAttempt]);

  const currentProfile = profile && profile.uid === uid ? profile : null;
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signingOut,
        finishSignOut,
        profileSummary: currentProfile?.summary ?? null,
        profileStatus: currentProfile?.status ?? 'loading',
        setProfileSummary: (updated) => {
          if (auth?.currentUser?.uid !== updated.uid) return;
          // El resultado de una consulta anterior no debe sustituir un perfil recién guardado.
          profileRequest.current = null;
          setProfile(resolveProfile(updated));
        },
        retryProfile: () => {
          profileRequest.current = null;
          setProfile(null);
          setProfileAttempt((attempt) => attempt + 1);
        },
        getIdToken: async () =>
          auth?.currentUser ? auth.currentUser.getIdToken() : null,
        signOut: async () => {
          if (!auth) return;
          setSigningOut(true);
          try {
            await signOut(auth);
            updateSession(auth.currentUser);
          } catch (error) {
            finishSignOut();
            throw error;
          }
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// El proveedor y su hook se mantienen juntos para compartir el contexto privado.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth requiere AuthProvider');
  return context;
}
