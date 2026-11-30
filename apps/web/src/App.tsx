import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppearancePanel } from "@/components/shell/AppearancePanel";
import { useAppearance } from "@/hooks/useAppearance";
import { applyAppearance, DEFAULT_APPEARANCE, writeCache } from "@/lib/appearance";
import { Redirect, Route, Switch, useLocation } from "wouter";
import { loginUrlFor, loginUrlForExpiry, safeNext } from "@/lib/safe-next";
import { AppShell } from "@/components/AppShell";
import { AuthShell } from "@/components/shell/AuthShell";
import { EmptyState } from "@/components/ui/empty-state";
import { api, SESSION_EXPIRED_EVENT } from "@/lib/api";
import { ME_KEY, useMe } from "@/lib/auth";
import BoardPage from "./pages/BoardPage";
import AuthPage from "./pages/AuthPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import HomePage from "./pages/HomePage";
import ProfilePage from "./pages/ProfilePage";
import SettingsPage from "./pages/SettingsPage";
import ProgressPage from "./pages/ProgressPage";
import TimelinePage from "./pages/TimelinePage";
import WorkflowPage from "./pages/WorkflowPage";
import HelpPage from "./pages/HelpPage";
import SharedWithMePage from "./pages/SharedWithMePage";

/**
 * Keeps the shared appearance store subscribed while signed in. The store loads the user's saved look when its first
 * subscriber arrives and applies and caches it (mode and theme included) only when it differs, so the look follows the
 * account even while the drawer and the palette, its other readers, are closed.
 */
function AppearanceSync() {
  useAppearance();
  return null;
}

/** Where a signed-out visit to `path` goes: sign-in, which brings them back to it. The bare root needs no `next`. */
function signInFor(path: string): string {
  return path === "/" ? "/login" : loginUrlFor(path);
}

/** The signed-out pages: sign-in, sign-up and the reset page. Any other path asks to sign in first. */
function SignedOutRoutes() {
  return (
    <Switch>
      <Route path="/login">
        <AuthPage mode="login" />
      </Route>
      <Route path="/signup">
        <AuthPage mode="signup" />
      </Route>
      <Route path="/reset-password">
        <ResetPasswordPage />
      </Route>
      <Route>
        <Redirect to={signInFor(window.location.pathname + window.location.search)} replace />
      </Route>
    </Switch>
  );
}

export default function App() {
  const queryClient = useQueryClient();
  const me = useMe();
  const user = me.data;
  const [retrying, setRetrying] = useState(false);

  const [, navigate] = useLocation();

  useEffect(() => {
    function onExpired() {
      const path = window.location.pathname + window.location.search;
      if (/^\/(login|signup)(?:[/?#]|$)/.test(path)) return;
      navigate(loginUrlForExpiry(path), { replace: true });
      queryClient.setQueryData(ME_KEY, null);
    }
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [navigate, queryClient]);

  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      navigate("/login?signedout=1", { replace: true });
      writeCache(DEFAULT_APPEARANCE, applyAppearance(DEFAULT_APPEARANCE));
      queryClient.setQueryData(ME_KEY, null);
      queryClient.removeQueries({ queryKey: ["todos"] });
      queryClient.removeQueries({ queryKey: ["lists"] });
      queryClient.removeQueries({ queryKey: ["shared-lists"] });
    },
  });

  // The session check has not answered with a user or a 401 yet: a pending check, or one that failed for another reason
  // (which says nothing about whether the user is signed in). Retry keeps the connection notice up while it runs.
  if (user === undefined) {
    if (!me.isError && !retrying) return <AuthShell state="opening" />;
    const retry = () => {
      setRetrying(true);
      void me.refetch().finally(() => setRetrying(false));
    };
    return <AuthShell state="connection" onRetry={retry} retrying={retrying} />;
  }

  // The same AuthShell as the states above, so the backdrop is not rebuilt when the check settles on signed out.
  if (user === null) {
    return (
      <AuthShell>
        <SignedOutRoutes />
      </AuthShell>
    );
  }

  return (
    <AppShell user={user} onSignOut={() => logout.mutate()} signingOut={logout.isPending} appearanceSlot={<AppearancePanel />}>
      <AppearanceSync key={user.id} />
      <Switch>
        <Route path="/">
          <HomePage />
        </Route>
        <Route path="/board">
          <BoardPage />
        </Route>
        <Route path="/timeline">
          <TimelinePage />
        </Route>
        <Route path="/progress">
          <ProgressPage />
        </Route>
        <Route path="/profile">
          <ProfilePage user={user} />
        </Route>
        <Route path="/settings">
          <SettingsPage />
        </Route>
        <Route path="/workflow">
          <WorkflowPage />
        </Route>
        <Route path="/shared">
          <SharedWithMePage />
        </Route>
        <Route path="/help">
          <HelpPage />
        </Route>
        <Route path="/login">
          <Redirect to={safeNext(new URLSearchParams(window.location.search).get("next")) ?? "/"} />
        </Route>
        <Route path="/signup">
          <Redirect to="/" />
        </Route>
        <Route path="/reset-password">
          <ResetPasswordPage />
        </Route>
        <Route>
          <EmptyState
            title="Page not found"
            body="This page does not exist or has moved."
            action={{ label: "Back to your list", href: "/" }}
          />
        </Route>
      </Switch>
    </AppShell>
  );
}
