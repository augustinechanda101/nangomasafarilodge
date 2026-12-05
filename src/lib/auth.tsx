import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './supabase';
import { setCurrentUser } from './data';
import LoadingScreen from '../components/LoadingScreen';

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: 'staff' | 'reception' | 'gm' | 'restaurant';
  status: string;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? error.message : null;
}

export async function signOut() {
  await supabase.auth.signOut();
}

export function useSession() {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(!!data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(!!s));
    return () => sub.subscription.unsubscribe();
  }, []);
  return { loading, session };
}

export function useProfile(): Profile | null {
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      const u = data.session.user;
      // Fallback: auth metadata is always readable by the client
      const meta = u.user_metadata as { name?: string; role?: Profile['role'] } | undefined;
      setProfile({
        id: u.id,
        name: meta?.name ?? u.email ?? '',
        email: u.email ?? '',
        role: meta?.role ?? 'staff',
        status: 'approved',
      });
      // Preferred: the users table row (needs the RLS read policy)
      const { data: row } = await supabase
        .from('users')
        .select('id, name, email, role, status')
        .eq('id', u.id)
        .maybeSingle();
      if (row) setProfile(row as Profile);
      setCurrentUser({ id: u.id, name: (row as Profile | null)?.name ?? meta?.name ?? u.email ?? '' });
    });
  }, []);
  return profile;
}

// Redirects to /login without a session; bounces wrong roles to their own home page
const homeFor = (role?: string) =>
  role === 'gm' ? '/gm' : role === 'reception' ? '/reception' : role === 'restaurant' ? '/bar' : '/staff';

export function RequireAuth({ children, roles }: { children: ReactNode; roles?: string[] }) {
  const { loading, session } = useSession();
  const profile = useProfile();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (loading) return;
    if (!session) {
      const portal =
        location.pathname.startsWith('/reception') ? 'reception'
          : location.pathname.startsWith('/gm') ? 'gm'
          : location.pathname.startsWith('/bar') ? 'restaurant'
          : 'staff';
      navigate(`/login?portal=${portal}`, { replace: true });
      return;
    }
    if (profile && profile.status === 'disabled') {
      signOut();
      navigate('/login', { replace: true });
      return;
    }
    if (roles && profile && !roles.includes(profile.role)) {
      navigate(homeFor(profile.role), { replace: true });
    }
  }, [loading, session, profile, roles, navigate, location.pathname]);

  if (loading || !session) return <LoadingScreen />;
  if (roles && !profile) return <LoadingScreen />;
  if (roles && profile && !roles.includes(profile.role)) return <LoadingScreen />;
  return <>{children}</>;
}
