import { ClerkProvider, SignIn, SignUp, UserButton, useAuth } from '@clerk/clerk-react';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { setTokenSource } from './queryClient';

/**
 * The app's only contact with Clerk. Pages read the session through
 * useSession() so they do not depend on Clerk being configured — without a
 * publishable key the public pages still render, signed out.
 */
const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
export const authConfigured = Boolean(publishableKey);

interface Session {
  isLoaded: boolean;
  isSignedIn: boolean;
}
const SessionContext = createContext<Session>({ isLoaded: true, isSignedIn: false });
export const useSession = () => useContext(SessionContext);

function ClerkSession({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  useEffect(() => {
    setTokenSource(() => getToken());
    return () => setTokenSource(null);
  }, [getToken]);
  return <SessionContext.Provider value={{ isLoaded, isSignedIn: Boolean(isSignedIn) }}>{children}</SessionContext.Provider>;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  if (!publishableKey) return <>{children}</>;
  return (
    <ClerkProvider publishableKey={publishableKey} afterSignOutUrl="/" signInUrl="/sign-in" signUpUrl="/sign-up">
      <ClerkSession>{children}</ClerkSession>
    </ClerkProvider>
  );
}

const clerkAppearance = { variables: { borderRadius: '0.5rem', fontFamily: '"Hanken Grotesk Variable", system-ui, sans-serif' } };

export function SignInCard() {
  if (!publishableKey) return <NotConfigured />;
  return <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" fallbackRedirectUrl="/dashboard" appearance={clerkAppearance} />;
}
export function SignUpCard() {
  if (!publishableKey) return <NotConfigured />;
  return <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/dashboard" appearance={clerkAppearance} />;
}
export function AccountButton() {
  if (!publishableKey) return null;
  return <UserButton />;
}

function NotConfigured() {
  return (
    <p className="max-w-sm rounded-lg border bg-card p-6 text-sm text-muted-foreground">
      Sign-in is not configured yet. Set <code className="font-mono text-foreground">VITE_CLERK_PUBLISHABLE_KEY</code> and restart.
    </p>
  );
}
