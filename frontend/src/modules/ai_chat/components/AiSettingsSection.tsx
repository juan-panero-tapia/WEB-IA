import { FormEvent, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  useMyAiKeys,
  useCreateMyAiKey,
  useUpdateMyAiKey,
  useDeleteMyAiKey,
  useMyAiAccess,
} from "@/modules/ai_chat/hooks/useAiSettings";
import type { AiProvider, AiProviderKey } from "@/modules/ai_chat/types";

// ── Provider metadata ──────────────────────────────────────────────────────────

const PROVIDERS: { value: AiProvider; label: string; defaultModel: string; defaultUrl: string }[] = [
  {
    value: "deepseek",
    label: "DeepSeek",
    defaultModel: "deepseek-v4-flash",
    defaultUrl: "https://api.deepseek.com",
  },
  {
    value: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4o-mini",
    defaultUrl: "https://api.openai.com/v1",
  },
  {
    value: "groq",
    label: "Groq",
    defaultModel: "llama-3.3-70b-versatile",
    defaultUrl: "https://api.groq.com/openai/v1",
  },
  {
    value: "together",
    label: "Together AI",
    defaultModel: "meta-llama/Llama-3-70b-chat-hf",
    defaultUrl: "https://api.together.xyz/v1",
  },
];

const PROVIDER_BADGE: Record<AiProvider, string> = {
  deepseek: "bg-blue-100 text-blue-800",
  openai: "bg-green-100 text-green-800",
  groq: "bg-orange-100 text-orange-800",
  together: "bg-purple-100 text-purple-800",
};

function ProviderBadge({ provider }: { provider: AiProvider }) {
  const meta = PROVIDERS.find((p) => p.value === provider);
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${PROVIDER_BADGE[provider]}`}
    >
      {meta?.label ?? provider}
    </span>
  );
}

// ── Add Key Form ───────────────────────────────────────────────────────────────

function AddKeyForm({ onClose }: { onClose: () => void }) {
  const create = useCreateMyAiKey();

  const [provider, setProvider] = useState<AiProvider>("deepseek");
  const [label, setLabel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("deepseek-v4-flash");
  const [baseUrl, setBaseUrl] = useState("https://api.deepseek.com");
  const [error, setError] = useState("");

  function handleProviderChange(p: AiProvider) {
    const meta = PROVIDERS.find((x) => x.value === p)!;
    setProvider(p);
    setModel(meta.defaultModel);
    setBaseUrl(meta.defaultUrl);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await create.mutateAsync({
        provider,
        api_key: apiKey,
        model,
        label,
        base_url: baseUrl || null,
      });
      onClose();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Error al guardar la clave");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pt-4 border-t mt-4">
      <div className="space-y-2">
        <Label>Proveedor</Label>
        <div className="flex gap-2 flex-wrap">
          {PROVIDERS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => handleProviderChange(p.value)}
              className={`px-3 py-1 rounded-md text-xs font-medium border transition-colors ${
                provider === p.value
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border hover:bg-accent"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="ai-label">Etiqueta</Label>
          <Input
            id="ai-label"
            placeholder="Mi clave DeepSeek"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ai-key">API Key</Label>
          <Input
            id="ai-key"
            type="password"
            placeholder="sk-..."
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            required
            minLength={8}
            autoComplete="off"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="ai-model">Modelo</Label>
          <Input
            id="ai-model"
            placeholder="deepseek-v4-flash"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ai-url">
            Base URL{" "}
            <span className="text-xs text-muted-foreground">(opcional)</span>
          </Label>
          <Input
            id="ai-url"
            placeholder="https://api.deepseek.com"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={create.isPending}>
          {create.isPending ? "Guardando…" : "Guardar clave"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

// ── Key row ────────────────────────────────────────────────────────────────────

function KeyRow({ k }: { k: AiProviderKey }) {
  const update = useUpdateMyAiKey();
  const remove = useDeleteMyAiKey();
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function toggleActive() {
    await update.mutateAsync({ id: k.id, is_active: !k.is_active });
  }

  async function handleDelete() {
    await remove.mutateAsync(k.id);
  }

  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b last:border-0">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <ProviderBadge provider={k.provider} />
          <span className="text-sm font-medium">{k.label}</span>
          {k.is_active ? (
            <span className="text-xs text-green-600 font-medium">Activa</span>
          ) : (
            <span className="text-xs text-muted-foreground">Inactiva</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {k.model} &middot; {k.key_masked}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          className="text-xs h-7"
          onClick={toggleActive}
          disabled={update.isPending}
        >
          {k.is_active ? "Desactivar" : "Activar"}
        </Button>
        {confirmDelete ? (
          <>
            <Button
              variant="destructive"
              size="sm"
              className="text-xs h-7"
              onClick={handleDelete}
              disabled={remove.isPending}
            >
              Confirmar
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-7"
              onClick={() => setConfirmDelete(false)}
            >
              No
            </Button>
          </>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="text-xs h-7 text-destructive hover:text-destructive"
            onClick={() => setConfirmDelete(true)}
          >
            Eliminar
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Main section component ─────────────────────────────────────────────────────

export function AiSettingsSection() {
  const { data: myKeys = [], isLoading: keysLoading } = useMyAiKeys();
  const { data: myAccess = [], isLoading: accessLoading } = useMyAiAccess();
  const [showAddForm, setShowAddForm] = useState(false);

  const activeOwnKey = myKeys.find((k) => k.is_active);
  const activeGrantedKey = myAccess[0];

  return (
    <div className="space-y-4">
      {/* ── Status ── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Configuracion de IA</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Estado actual:</span>
            {activeOwnKey ? (
              <span className="font-medium text-green-700">
                Usando tu clave propia &mdash; {activeOwnKey.label} ({activeOwnKey.model})
              </span>
            ) : activeGrantedKey ? (
              <span className="font-medium text-blue-700">
                Usando clave de la plataforma &mdash; {activeGrantedKey.key_label} (
                {activeGrantedKey.key_model})
              </span>
            ) : (
              <span className="font-medium text-orange-700">
                Sin clave configurada &mdash; el asistente no estara disponible
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Prioridad: clave propia &gt; clave de la plataforma &gt; clave global del sistema.
          </p>
        </CardContent>
      </Card>

      {/* ── My Keys ── */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Mis claves de IA</CardTitle>
            {!showAddForm && (
              <Button size="sm" variant="outline" onClick={() => setShowAddForm(true)}>
                Anadir clave
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {keysLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : myKeys.length === 0 && !showAddForm ? (
            <p className="text-sm text-muted-foreground">
              No tienes ninguna clave propia. Anade una para usar tu propia cuenta de IA.
            </p>
          ) : (
            <div>
              {myKeys.map((k) => (
                <KeyRow key={k.id} k={k} />
              ))}
            </div>
          )}
          {showAddForm && <AddKeyForm onClose={() => setShowAddForm(false)} />}
        </CardContent>
      </Card>

      {/* ── Platform Access ── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Acceso concedido por la plataforma</CardTitle>
        </CardHeader>
        <CardContent>
          {accessLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : myAccess.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              El administrador no te ha concedido acceso a ninguna clave de la plataforma.
            </p>
          ) : (
            <div className="space-y-2">
              {myAccess.map((g) => (
                <div key={g.grant_id} className="flex items-center gap-3 py-1">
                  <ProviderBadge provider={g.key_provider} />
                  <div className="text-sm">
                    <span className="font-medium">{g.key_label}</span>
                    <span className="text-muted-foreground ml-2">{g.key_model}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
