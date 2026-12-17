import type { ReactNode } from 'react';
import { Redirect, Route, Switch } from 'wouter';
import { AppShell, Wordmark } from '@/components/AppShell';
import { MissingPage } from '@/components/PublicBits';
import { Skeleton } from '@/components/ui/skeleton';
import { SignInCard, SignUpCard, useSession } from '@/lib/auth';
import Billing from '@/pages/Billing';
import Categories from '@/pages/Categories';
import Dashboard from '@/pages/Dashboard';
import Preview from '@/pages/Preview';
import FeedbackInbox from '@/pages/FeedbackInbox';
import Landing from '@/pages/Landing';
import ProjectEditor from '@/pages/ProjectEditor';
import PublicPortfolio from '@/pages/PublicPortfolio';
import PublicProject from '@/pages/PublicProject';
import YourPage from '@/pages/YourPage';

/** Member area gate. Signed-out visitors are sent to sign in; the server enforces the same thing on every API route. */
function Members({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useSession();
  if (!isLoaded) {
    return (
      <div className="container space-y-6 py-10" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!isSignedIn) return <Redirect to="/sign-in" />;
  return <AppShell>{children}</AppShell>;
}

function AuthPage({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="flex flex-col items-center gap-8">
        <Wordmark className="text-2xl" />
        {children}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Switch>
      <Route path="/" component={Landing} />
      <Route path="/sign-in/*?">
        <AuthPage>
          <SignInCard />
        </AuthPage>
      </Route>
      <Route path="/sign-up/*?">
        <AuthPage>
          <SignUpCard />
        </AuthPage>
      </Route>
      <Route path="/u/:username">{(p) => <PublicPortfolio username={p.username} />}</Route>
      <Route path="/u/:username/:slug">{(p) => <PublicProject username={p.username} slug={p.slug} />}</Route>
      <Route path="/dashboard">
        <Members>
          <Dashboard />
        </Members>
      </Route>
      <Route path="/dashboard/projects/:id">
        {(p) => (
          <Members>
            <ProjectEditor key={p.id} id={p.id} />
          </Members>
        )}
      </Route>
      <Route path="/dashboard/categories">
        <Members>
          <Categories />
        </Members>
      </Route>
      <Route path="/dashboard/page">
        <Members>
          <YourPage />
        </Members>
      </Route>
      <Route path="/dashboard/preview">
        <Members>
          <Preview />
        </Members>
      </Route>
      <Route path="/dashboard/feedback">
        <Members>
          <FeedbackInbox />
        </Members>
      </Route>
      <Route path="/dashboard/billing">
        <Members>
          <Billing />
        </Members>
      </Route>
      <Route>
        <MissingPage title="Nothing here" body="That address does not lead anywhere." />
      </Route>
    </Switch>
  );
}
