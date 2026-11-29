import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppearancePanel } from "@/components/shell/AppearancePanel";
import { useAppearance } from "@/hooks/useAppearance";
import { applyAppearance, DEFAULT_APPEARANCE, writeCache } from "@/lib/appearance";
import { Redirect, Route, Switch, useLocation } from "wouter";
import { loginUrlForExpiry, safeNext } from "@/lib/safe-next";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { ListSkeleton } from "@/components/ui/skeleton";
import { api, SESSION_EXPIRED_EVENT, type ProfileUser } from "@/lib/api";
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

export default function App() {
  const queryClient = useQueryClient();
  const me = useMe();
  const user: ProfileUser | null = me.data ?? null;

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

  return (
    <AppShell
      user={user}
      authLoading={me.isLoading}
      onSignOut={() => logout.mutate()}
      signingOut={logout.isPending}
      appearanceSlot={user ? <AppearancePanel /> : null}
    >
      {user && <AppearanceSync key={user.id} />}
      {me.isLoading ? (
        <ListSkeleton label="Loading your account" />
      ) : me.isError ? (
        <ErrorNotice title="Could not load your account" message={me.error.message} retry={() => me.refetch()} />
      ) : (
        <Switch>
          <Route path="/">{user ? <HomePage /> : <Redirect to="/login" />}</Route>
          <Route path="/board">{user ? <BoardPage /> : <Redirect to="/login" />}</Route>
          <Route path="/timeline">{user ? <TimelinePage /> : <Redirect to="/login" />}</Route>
          <Route path="/progress">{user ? <ProgressPage /> : <Redirect to="/login" />}</Route>
          <Route path="/profile">{user ? <ProfilePage user={user} /> : <Redirect to="/login" />}</Route>
          <Route path="/settings">{user ? <SettingsPage /> : <Redirect to="/login" />}</Route>
          <Route path="/workflow">{user ? <WorkflowPage /> : <Redirect to="/login" />}</Route>
          <Route path="/shared">{user ? <SharedWithMePage /> : <Redirect to="/login" />}</Route>
          <Route path="/help">{user ? <HelpPage /> : <Redirect to="/login" />}</Route>
          <Route path="/login">{user ? <Redirect to={safeNext(new URLSearchParams(window.location.search).get("next")) ?? "/"} /> : <AuthPage mode="login" />}</Route>
          <Route path="/signup">{user ? <Redirect to="/" /> : <AuthPage mode="signup" />}</Route>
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
      )}
    </AppShell>
  );
}
