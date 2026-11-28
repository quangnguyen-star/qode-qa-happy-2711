import { formatDateTime } from "@/lib/format";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { CopyButton } from "@/components/CopyButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmInline } from "@/components/ui/confirm-inline";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorNotice } from "@/components/ui/error-notice";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { api, type ApiKey, type CreatedApiKey, type McpTool } from "@/lib/api";

const KEYS_KEY = ["api-keys"] as const;
const NAME_MAX = 60;
const NAME_ERROR = `Enter a key name of 1–${NAME_MAX} characters`;

function lastUsed(value: string | null): string {
  return value ? formatDateTime(value) || value : "Never";
}

function firstSentence(text: string): string {
  const match = text.trim().match(/^.*?[.!?](?=\s|$)/s);
  return match ? match[0] : text.trim();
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

function KeyRow({ k, onRevoked }: { k: ApiKey; onRevoked: (id: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const revoke = useMutation({
    mutationFn: () => api.deleteApiKey(k.id),
    onSuccess: () => onRevoked(k.id),
    onError: () => setFailed(true),
  });

  return (
    <li
      data-testid={`api-key-row-${k.id}`}
      className="flex flex-wrap items-center justify-between gap-2 text-sm"
    >
      <span className="break-words">
        <span className="font-medium">{k.name}</span>{" "}
        <code data-testid={`api-key-prefix-${k.id}`}>{k.prefix}</code>{" "}
        <span data-testid={`api-key-last-used-${k.id}`}>Last used: {lastUsed(k.lastUsedAt)}</span>
      </span>
      {confirming ? (
        <ConfirmInline
          message={`Revoke "${k.name}"? Anything using it will stop working.`}
          confirmLabel="Revoke"
          onConfirm={() => {
            setConfirming(false);
            setFailed(false);
            revoke.mutate();
          }}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={revoke.isPending}
          data-testid={`api-key-revoke-${k.id}`}
          aria-label={`Revoke key "${k.name}"`}
          onClick={() => setConfirming(true)}
        >
          Revoke
        </Button>
      )}
      {failed && (
        <div className="w-full">
          <ErrorNotice message="We could not revoke the key. Check your connection and try again." />
        </div>
      )}
    </li>
  );
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const keys = useQuery({ queryKey: KEYS_KEY, queryFn: () => api.listApiKeys() });

  const tools = useQuery({ queryKey: ["mcp-tools"], queryFn: () => api.listMcpTools() });

  const isEmpty = !!keys.data && keys.data.length === 0;

  const create = useMutation({
    mutationFn: (keyName: string) => api.createApiKey(keyName),
    onSuccess: (key) => {
      setCreated(key);
      setCopied(false);
      setCopyFailed(false);
      setName("");
      queryClient.invalidateQueries({ queryKey: KEYS_KEY });
    },
    onError: () => setError("We could not create the key. Check your connection and try again."),
  });

  function onRevoked(id: string) {
    if (created?.id === id) setCreated(null);
    queryClient.invalidateQueries({ queryKey: KEYS_KEY });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNameError(null);
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > NAME_MAX) {
      setNameError(NAME_ERROR);
      document.getElementById("api-key-name")?.focus();
      return;
    }
    create.mutate(trimmed);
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
          <section aria-labelledby="connect-claude-heading" data-testid="connect-claude" className="space-y-2 text-sm">
            <h3 id="connect-claude-heading" className="text-sm font-semibold">
              Connect Claude
            </h3>
            <ol className="list-decimal space-y-3 pl-5">
              <li>Create a key below. It is shown once, so copy it when it appears.</li>
              <li className="space-y-1">
                <p>Add a custom connector (MCP server) in Claude with this URL and header.</p>
                <p>
                  MCP URL: <code data-testid="mcp-url">{`${window.location.origin}/mcp`}</code>{" "}
                  <CopyButton text={`${window.location.origin}/mcp`} label="Copy URL" testId="copy-mcp-url" />
                </p>
                <p data-testid="mcp-auth-hint" className="text-[var(--color-muted-foreground)]">
                  <code>Authorization: Bearer &lt;key&gt;</code>
                </p>
              </li>
              <li>The tools Claude can use are listed below.</li>
            </ol>
            <p>
              <a href="/help#help-api-keys" data-testid="connect-claude-help" className="underline">
                More about API keys in Help
              </a>
            </p>
          </section>
          <form onSubmit={onSubmit} noValidate className="flex flex-wrap items-start gap-2">
            <div className="min-w-0 flex-1 basis-48">
              <Field id="api-key-name" label="Key name" error={nameError ?? undefined}>
                <Input
                  data-testid="api-key-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    const len = e.target.value.trim().length;
                    if (nameError && len >= 1 && len <= NAME_MAX) setNameError(null);
                  }}
                />
              </Field>
            </div>
            <Button
              type="submit"
              variant={isEmpty ? "secondary" : "primary"}
              data-testid="api-key-create"
              disabled={create.isPending}
              className="mt-6"
            >
              Create key
            </Button>
          </form>
          {error && <ErrorNotice title="Something went wrong" message={error} />}
          {created && (
            <div data-testid="api-key-created" className="space-y-2 rounded-md border border-[var(--color-border)] p-3 text-sm">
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
                  <span role="alert" data-testid="api-key-copy-failed">Copy failed, select the key and copy it manually</span>
                )}
              </div>
            </div>
          )}
          {keys.isLoading ? (
            <ListSkeleton rows={2} label="Loading keys" />
          ) : keys.isError ? (
            <ErrorNotice
              title="Could not load your keys"
              message="Your API keys did not load. Check your connection and try again."
              retry={() => void keys.refetch()}
            />
          ) : isEmpty ? (
            <div data-testid="api-keys-empty">
              <EmptyState
                title="No API keys yet"
                body="Create a key to connect an MCP client to your todos."
                action={{ label: "Create a key", onClick: () => document.getElementById("api-key-name")?.focus() }}
              />
            </div>
          ) : (
            <ul className="space-y-3">
              {keys.data?.map((k) => (
                <KeyRow key={k.id} k={k} onRevoked={onRevoked} />
              ))}
            </ul>
          )}
          <details className="space-y-2" data-testid="mcp-tools">
            <summary className="cursor-pointer text-sm font-semibold">Tools Claude can use</summary>
            {tools.isLoading ? (
              <div data-testid="mcp-tools-loading">
                <ListSkeleton rows={3} label="Loading tools" />
              </div>
            ) : tools.isError ? (
              <div data-testid="mcp-tools-error">
                <ErrorNotice
                  title="Could not load tools"
                  message="The tool list did not load. Check your connection and try again."
                  retry={() => void tools.refetch()}
                />
              </div>
            ) : tools.data && tools.data.length > 0 ? (
              <ul className="space-y-2">
                {tools.data.map((t) => {
                  const params = toolParams(t);
                  return (
                    <li key={t.name} data-testid={`mcp-tool-${t.name}`} className="rounded-md border border-[var(--color-border)] p-2 text-sm">
                      <code data-testid={`mcp-tool-name-${t.name}`} className="break-all font-medium">{t.name}</code>
                      <p data-testid={`mcp-tool-description-${t.name}`} className="text-[var(--color-muted-foreground)]">
                        {firstSentence(t.description)}
                      </p>
                      <details>
                        <summary className="cursor-pointer text-xs">Parameters</summary>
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
                      </details>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p data-testid="mcp-tools-empty" className="text-sm text-[var(--color-muted-foreground)]">
                No tools available.
              </p>
            )}
          </details>
        </section>
        <section aria-labelledby="workflow-heading" className="space-y-2">
          <h2 id="workflow-heading" className="text-lg font-semibold">
            Workflow
          </h2>
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Define your own stages and which stage a todo can move to next.
          </p>
          <Link href="/workflow" data-testid="workflow-link" className="inline-flex min-h-11 items-center text-sm underline">
            Edit workflow stages
          </Link>
        </section>
      </CardContent>
    </Card>
  );
}
