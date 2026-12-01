import { FormEvent, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import SectionHero from "@/shared/components/SectionHero";
import {
  usePlatformAiKeys,
  useCreatePlatformAiKey,
  useUpdatePlatformAiKey,
  useDeletePlatformAiKey,
  useAiGrants,
  useCreateAiGrant,
  useRevokeAiGrant,
} from "@/modules/ai_chat/hooks/useAiSettings";
import { useAthletes } from "@/modules/athletes/hooks/useAthletes";
import type { AiProvider, AiProviderKey, AiGrant } from "@/modules/ai_chat/types";

// ── Provider metadata ──────────────────────────────────────────────────────────

const PROVIDERS: { value: AiProvider; label: string; defaultModel: string; defaultUrl: string }[] = [
  { value: "deepseek", label: "DeepSeek", defaultModel: "deepseek-v4-flash", defaultUrl: "https://api.deepseek.com" },
  { value: "openai",   label: "OpenAI",   defaultModel: "gpt-4o-mini",       defaultUrl: "https://api.openai.com/v1" },
  { value: "groq",     label: "Groq",     defaultModel: "llama-3.3-70b-versatile", defaultUrl: "https://api.groq.com/openai/v1" },
  { value: "together", label: "Together", defaultModel: "meta-llama/Llama-3-70b-chat-hf", defaultUrl: "https://api.together.xyz/v1" },
];

const PROVIDER_BADGE: Record<AiProvider, string> = {
  deepseek: "bg-blue-100 text-blue-800",
  openai:   "bg-green-100 text-green-800",
  groq:     "bg-orange-100 text-orange-800",
  together: "bg-purple-100 text-purple-800",
};

function ProviderBadge({ provider }: { provider: AiProvider }) {
  const meta = PROVIDERS.find((p) => p.value === provider);
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${PROVIDER_BADGE[provider]}`}>
      {meta?.label ?? provider}
    </span>
  );
}

// ── Platform Key Form ──────────────────────────────────────────────────────────

function PlatformKeyForm({ onClose }: { onClose: () => void }) {
  const create = useCreatePlatformAiKey();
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
      await create.mutateAsync({ provider, api_key: apiKey, model, label, base_url: baseUrl || null });
      onClose();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Error al crear la clave");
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
                provider === p.value ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-accent"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="pk-label">Etiqueta</Label>
          <Input id="pk-label" placeholder="Clave principal DeepSeek" value={label} onChange={(e) => setLabel(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pk-key">API Key</Label>
          <Input id="pk-key" type="password" placeholder="sk-..." value={apiKey} onChange={(e) => setApiKey(e.target.value)} required minLength={8} autoComplete="off" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="pk-model">Modelo</Label>
          <Input id="pk-model" value={model} onChange={(e) => setModel(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pk-url">Base URL</Label>
          <Input id="pk-url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={create.isPending}>
          {create.isPending ? "Creando…" : "Crear clave"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cancelar</Button>
      </div>
    </form>
  );
}

// ── Platform Key Row ───────────────────────────────────────────────────────────

function PlatformKeyRow({ k }: { k: AiProviderKey }) {
  const update = useUpdatePlatformAiKey();
  const remove = useDeletePlatformAiKey();
  const [confirmDelete, setConfirmDelete] = useState(false);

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
          {k.base_url && <> &middot; {k.base_url}</>}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <Button
          variant="ghost" size="sm" className="text-xs h-7"
          onClick={() => update.mutateAsync({ id: k.id, is_active: !k.is_active })}
          disabled={update.isPending}
        >
          {k.is_active ? "Desactivar" : "Activar"}
        </Button>
        {confirmDelete ? (
          <>
            <Button variant="destructive" size="sm" className="text-xs h-7" onClick={() => remove.mutateAsync(k.id)} disabled={remove.isPending}>
              Confirmar
            </Button>
            <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => setConfirmDelete(false)}>No</Button>
          </>
        ) : (
          <Button variant="ghost" size="sm" className="text-xs h-7 text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
            Eliminar
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Grant Row ──────────────────────────────────────────────────────────────────

function GrantRow({ g }: { g: AiGrant }) {
  const revoke = useRevokeAiGrant();
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b last:border-0">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <ProviderBadge provider={g.key_provider} />
          <span className="text-sm font-medium">{g.athlete_name}</span>
          <span className="text-xs text-muted-foreground">{g.athlete_email}</span>
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {g.key_label} &middot; {g.key_model}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {confirm ? (
          <>
            <Button variant="destructive" size="sm" className="text-xs h-7" onClick={() => revoke.mutateAsync(g.id)} disabled={revoke.isPending}>
              Revocar
            </Button>
            <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => setConfirm(false)}>No</Button>
          </>
        ) : (
          <Button variant="ghost" size="sm" className="text-xs h-7 text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>
            Revocar acceso
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Grant Form ─────────────────────────────────────────────────────────────────

function GrantForm({ onClose }: { onClose: () => void }) {
  const createGrant = useCreateAiGrant();
  const { data: platformKeys = [] } = usePlatformAiKeys();
  const { data: athletesData } = useAthletes("", 1, 100);
  const athletes = athletesData?.data ?? [];

  const [athleteId, setAthleteId] = useState("");
  const [keyId, setKeyId] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!athleteId || !keyId) {
      setError("Selecciona un atleta y una clave");
      return;
    }
    try {
      await createGrant.mutateAsync({
        athlete_user_id: Number(athleteId),
        key_id: Number(keyId),
      });
      onClose();
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : "Error al conceder acceso");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pt-4 border-t mt-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="grant-athlete">Atleta</Label>
          <select
            id="grant-athlete"
            value={athleteId}
            onChange={(e) => setAthleteId(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            required
          >
            <option value="">Selecciona atleta…</option>
            {athletes.map((a) => (
              <option key={a.user_id} value={a.user_id}>
                {a.first_name} {a.last_name} ({a.email})
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="grant-key">Clave de plataforma</Label>
          <select
            id="grant-key"
            value={keyId}
            onChange={(e) => setKeyId(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            required
          >
            <option value="">Selecciona clave…</option>
            {platformKeys.filter((k) => k.is_active).map((k) => (
              <option key={k.id} value={k.id}>
                {k.label} ({k.provider} / {k.model})
              </option>
            ))}
          </select>
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={createGrant.isPending}>
          {createGrant.isPending ? "Concediendo…" : "Conceder acceso"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cancelar</Button>
      </div>
    </form>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function AdminAiKeysPage() {
  const { user } = useAuthStore();
  if (user?.role !== "admin") return <Navigate to={user?.role === "coach" ? "/coach" : "/dashboard"} replace />;

  const { data: platformKeys = [], isLoading: keysLoading } = usePlatformAiKeys();
  const { data: grants = [], isLoading: grantsLoading } = useAiGrants();

  const [showKeyForm, setShowKeyForm] = useState(false);
  const [showGrantForm, setShowGrantForm] = useState(false);

  return (
    <div className="max-w-3xl space-y-6">
      <SectionHero
        badge="AI Access"
        title="Gestion de claves de IA"
        description="Administra proveedores, modelos y accesos concedidos a atletas con el mismo patron visual del resto del entorno."
        chips={["Providers", "Keys", "Grants", "Admin"]}
      />

      {/* ── Platform keys ── */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Claves de la plataforma</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Claves compartidas que puedes conceder a los atletas.
              </p>
            </div>
            {!showKeyForm && (
              <Button size="sm" variant="outline" onClick={() => setShowKeyForm(true)}>
                Anadir clave
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {keysLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : platformKeys.length === 0 && !showKeyForm ? (
            <p className="text-sm text-muted-foreground">
              No hay claves de plataforma configuradas.
            </p>
          ) : (
            platformKeys.map((k) => <PlatformKeyRow key={k.id} k={k} />)
          )}
          {showKeyForm && <PlatformKeyForm onClose={() => setShowKeyForm(false)} />}
        </CardContent>
      </Card>

      {/* ── Grants ── */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Accesos concedidos a atletas</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Atletas que pueden usar las claves de la plataforma.
              </p>
            </div>
            {!showGrantForm && platformKeys.some((k) => k.is_active) && (
              <Button size="sm" variant="outline" onClick={() => setShowGrantForm(true)}>
                Conceder acceso
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {grantsLoading ? (
            <p className="text-sm text-muted-foreground">Cargando…</p>
          ) : grants.length === 0 && !showGrantForm ? (
            <p className="text-sm text-muted-foreground">
              Ningún atleta tiene acceso concedido aún.
            </p>
          ) : (
            grants.map((g) => <GrantRow key={g.id} g={g} />)
          )}
          {showGrantForm && <GrantForm onClose={() => setShowGrantForm(false)} />}
        </CardContent>
      </Card>
    </div>
  );
}
