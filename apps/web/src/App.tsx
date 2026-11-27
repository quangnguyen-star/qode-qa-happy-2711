import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, Redirect, Route, Switch, useLocation } from "wouter";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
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
import SharedWithMePage from "./pages/SharedWithMePage";

export default function App() {
  const queryClient = useQueryClient();
  const me = useMe();
  const [location] = useLocation();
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
    <div className={`mx-auto px-4 py-10 ${location === "/board" || location === "/timeline" || location === "/progress" ? "max-w-5xl" : "max-w-2xl"}`}>
      <header className="mb-8 flex items-baseline justify-between">
        <Link href="/" className="text-xl font-semibold tracking-tight">
          qa-happy-2711
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <ThemeToggle />
          {user && (
            <>
              <span data-testid="user-name" className="font-medium">
                {user.displayName ?? user.email}
              </span>
              <span data-testid="user-email" className="text-[var(--color-muted-foreground)]">
                {user.email}
              </span>
              <nav aria-label="View" className="flex items-center gap-2">
                <Link href="/" className="underline">
                  List
                </Link>
                <Link href="/board" className="underline">
                  Board
                </Link>
                <Link href="/timeline" className="underline">
                  Timeline
                </Link>
                <Link href="/progress" className="underline">
                  Progress
                </Link>
              </nav>
              <Link href="/shared" className="underline">
                Shared with me
              </Link>
              <Link href="/profile" className="underline">
                Profile
              </Link>
              <Link href="/settings" className="underline">
                Settings
              </Link>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="logout"
                disabled={logout.isPending}
                onClick={() => logout.mutate()}
              >
                Sign out
              </Button>
            </>
          )}
        </div>
      </header>
      {me.isLoading ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">Loading…</p>
      ) : me.isError ? (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          {me.error.message}
        </p>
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
          <Route path="/login">{user ? <Redirect to="/" /> : <AuthPage mode="login" />}</Route>
          <Route path="/signup">{user ? <Redirect to="/" /> : <AuthPage mode="signup" />}</Route>
          <Route>
            <p className="text-[var(--color-muted-foreground)]">Not found.</p>
          </Route>
        </Switch>
      )}
    </div>
  );
}
