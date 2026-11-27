import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, type CreatedApiKey, type McpTool } from "@/lib/api";

const KEYS_KEY = ["api-keys"] as const;
const NAME_MAX = 60;
const NAME_ERROR = `Enter a key name of 1–${NAME_MAX} characters`;

function lastUsed(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "Never";
}

function toolParams(tool: McpTool): { name: string; type: string; required: boolean }[] {
  const props = tool.parameters?.properties ?? {};
  const required = tool.parameters?.required ?? [];
  return Object.entries(props).map(([pname, def]) => ({
    name: pname,
    type: Array.isArray(def?.type) ? def.type.join(" | ") : (def?.type ?? "any"),
    required: required.includes(pname),
  }));
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const keys = useQuery({ queryKey: KEYS_KEY, queryFn: () => api.listApiKeys() });

  const tools = useQuery({ queryKey: ["mcp-tools"], queryFn: () => api.listMcpTools() });

  const create = useMutation({
    mutationFn: (keyName: string) => api.createApiKey(keyName),
    onSuccess: (key) => {
      setCreated(key);
      setCopied(false);
      setCopyFailed(false);
      setName("");
      queryClient.invalidateQueries({ queryKey: KEYS_KEY });
    },
    onError: (err: Error) => setError(err.message),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => api.deleteApiKey(id),
    onSuccess: (_void, id) => {
      if (created?.id === id) setCreated(null);
      queryClient.invalidateQueries({ queryKey: KEYS_KEY });
    },
    onError: (err: Error) => setError(err.message),
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      setError(NAME_ERROR);
      return;
    }
    create.mutate(trimmed);
  }

  function onRevoke(id: string, keyName: string) {
    setError(null);
    if (!window.confirm(`Revoke API key "${keyName}"? Anything using it will stop working.`)) return;
    revoke.mutate(id);
  }

  async function onCopy() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.key);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <section aria-labelledby="api-keys-heading" className="space-y-4">
          <h2 id="api-keys-heading" className="text-lg font-semibold">
            API keys
          </h2>
          <div className="space-y-1 text-sm">
            <p>
              MCP URL: <code data-testid="mcp-url">{`${window.location.origin}/mcp`}</code>
            </p>
            <p data-testid="mcp-auth-hint" className="text-[var(--color-muted-foreground)]">
              <code>Authorization: Bearer &lt;key&gt;</code>
            </p>
          </div>
          <div className="space-y-2" data-testid="mcp-tools">
            <h3 className="text-sm font-semibold">Tools</h3>
            {tools.isLoading ? (
              <p data-testid="mcp-tools-loading" className="text-sm text-[var(--color-muted-foreground)]">
                Loading tools...
              </p>
            ) : tools.isError ? (
              <p role="alert" data-testid="mcp-tools-error" className="text-sm text-[var(--color-destructive)]">
                Could not load tools: {tools.error.message}
              </p>
            ) : tools.data && tools.data.length > 0 ? (
              <ul className="space-y-2">
                {tools.data.map((t) => {
                  const params = toolParams(t);
                  return (
                    <li key={t.name} data-testid={`mcp-tool-${t.name}`} className="rounded border p-2 text-sm">
                      <code data-testid={`mcp-tool-name-${t.name}`} className="font-medium">{t.name}</code>
                      <p data-testid={`mcp-tool-description-${t.name}`} className="text-[var(--color-muted-foreground)]">
                        {t.description}
                      </p>
                      <ul data-testid={`mcp-tool-params-${t.name}`} className="text-xs">
                        {params.length === 0 ? (
                          <li>No parameters</li>
                        ) : (
                          params.map((p) => (
                            <li key={p.name} data-testid={`mcp-tool-param-${t.name}-${p.name}`}>
                              <code>{p.name}</code>: {p.type} ({p.required ? "required" : "optional"})
                            </li>
                          ))
                        )}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p data-testid="mcp-tools-empty" className="text-sm text-[var(--color-muted-foreground)]">
                No tools available.
              </p>
            )}
          </div>
          <form onSubmit={onSubmit} noValidate className="flex items-end gap-2">
            <div className="flex-1 space-y-1">
              <label htmlFor="api-key-name" className="text-sm font-medium">
                Key name
              </label>
              <Input
                id="api-key-name"
                data-testid="api-key-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <Button type="submit" data-testid="api-key-create" disabled={create.isPending}>
              Create key
            </Button>
          </form>
          {error && (
            <p role="alert" data-testid="api-keys-error" className="text-sm text-[var(--color-destructive)]">
              {error}
            </p>
          )}
          {created && (
            <div data-testid="api-key-created" className="space-y-2 rounded border p-3 text-sm">
              <p>
                New key <strong>{created.name}</strong>
              </p>
              <code data-testid="api-key-value" className="block break-all">
                {created.key}
              </code>
              <p data-testid="api-key-notice">This key won't be shown again. Copy it now.</p>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" data-testid="api-key-copy" onClick={onCopy}>
                  Copy key
                </Button>
                {copied && (
                  <span role="status" data-testid="api-key-copied">
                    Copied
                  </span>
                )}
                {copyFailed && (
                  <span data-testid="api-key-copy-failed">Copy failed, select the key and copy it manually</span>
                )}
              </div>
            </div>
          )}
          {keys.isLoading ? (
            <p className="text-sm text-[var(--color-muted-foreground)]">Loading keys…</p>
          ) : keys.isError ? (
            <p role="alert" className="text-sm text-[var(--color-destructive)]">
              {keys.error.message}
            </p>
          ) : keys.data && keys.data.length > 0 ? (
            <ul className="space-y-2">
              {keys.data.map((k) => (
                <li
                  key={k.id}
                  data-testid={`api-key-row-${k.id}`}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span>
                    <span className="font-medium">{k.name}</span>{" "}
                    <code data-testid={`api-key-prefix-${k.id}`}>{k.prefix}</code>{" "}
                    <span data-testid={`api-key-last-used-${k.id}`}>Last used: {lastUsed(k.lastUsedAt)}</span>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid={`api-key-revoke-${k.id}`}
                    aria-label={`Revoke key "${k.name}"`}
                    disabled={revoke.isPending}
                    onClick={() => onRevoke(k.id, k.name)}
                  >
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p data-testid="api-keys-empty" className="text-sm text-[var(--color-muted-foreground)]">
              No API keys yet. Create one above to connect an MCP client.
            </p>
          )}
        </section>
        <section aria-labelledby="workflow-heading" className="space-y-2">
          <h2 id="workflow-heading" className="text-lg font-semibold">
            Workflow
          </h2>
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Define your own stages and which stage a todo can move to next.
          </p>
          <Link href="/workflow" data-testid="workflow-link" className="text-sm underline">
            Edit workflow stages
          </Link>
        </section>
      </CardContent>
    </Card>
  );
}
