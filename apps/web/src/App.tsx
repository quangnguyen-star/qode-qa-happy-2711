import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Redirect, Route, Switch } from "wouter";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { ListSkeleton } from "@/components/ui/skeleton";
import { api, type ProfileUser } from "@/lib/api";
import { ME_KEY, useMe } from "@/lib/auth";
import BoardPage from "./pages/BoardPage";
import AuthPage from "./pages/AuthPage";
import HomePage from "./pages/HomePage";
import ProfilePage from "./pages/ProfilePage";
import SettingsPage from "./pages/SettingsPage";
import ProgressPage from "./pages/ProgressPage";
import TimelinePage from "./pages/TimelinePage";
import WorkflowPage from "./pages/WorkflowPage";
import HelpPage from "./pages/HelpPage";
import SharedWithMePage from "./pages/SharedWithMePage";

export default function App() {
  const queryClient = useQueryClient();
  const me = useMe();
  const user: ProfileUser | null = me.data ?? null;

  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      queryClient.setQueryData(ME_KEY, null);
      queryClient.removeQueries({ queryKey: ["todos"] });
      queryClient.removeQueries({ queryKey: ["lists"] });
      queryClient.removeQueries({ queryKey: ["shared-lists"] });
    },
  });

  return (
    <AppShell user={user} onSignOut={() => logout.mutate()} signingOut={logout.isPending}>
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
          <Route path="/login">{user ? <Redirect to="/" /> : <AuthPage mode="login" />}</Route>
          <Route path="/signup">{user ? <Redirect to="/" /> : <AuthPage mode="signup" />}</Route>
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
