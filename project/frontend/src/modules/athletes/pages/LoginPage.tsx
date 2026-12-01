import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";

type Mode = "login" | "register";

const identityBadges = ["AI Training", "Garmin Connect", "Intervals.icu"];
const pmcTrend = [42, 48, 54, 51, 63, 71, 78];
const sleepTrend = [62, 68, 74, 71, 78, 81, 76];
const hrvTrend = [46, 51, 49, 57, 61, 58, 65];

function TrainingBoardIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M7 9h10" />
      <path d="M7 13h4" />
      <path d="M15 13h2" />
      <path d="M7 17h7" />
    </svg>
  );
}

function MetricsPulseIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
      <path d="M3 12h4l2.5-5 4 10 2.5-5H21" />
      <path d="M7 4h10" />
      <path d="M7 20h10" />
    </svg>
  );
}

const platformBanners = [
  {
    title: "Analisis de ejercicio accionable",
    text: "Convierte metricas de potencia, TSS, IF y zonas en decisiones faciles de ejecutar.",
    Icon: MetricsPulseIcon,
  },
  {
    title: "Workspace para atletas y coach",
    text: "Centraliza login, seguimiento, informes y entrenos listos para Garmin Connect.",
    Icon: TrainingBoardIcon,
  },
];

const workflowSteps = [
  "Sincroniza actividades y series desde Garmin Connect e Intervals.",
  "Interpreta carga, forma, FTP, zonas y tendencias del atleta.",
];

const trackedMetrics = ["TSS", "IF", "FTP", "TSB", "Carga", "Zonas", "FC", "Potencia"];

function TrendLine({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 100;
      const y = max === min ? 50 : 100 - ((value - min) / (max - min)) * 100;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-16 w-full overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" points={points} />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
}) {
  const [show, setShow] = useState(false);

  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        autoComplete={autoComplete}
        className="h-11 rounded-2xl border-white/15 bg-slate-950/40 pr-10 text-slate-50 placeholder:text-slate-400"
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-100"
        aria-label={show ? "Ocultar contrasena" : "Mostrar contrasena"}
      >
        {show ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [regFirstName, setRegFirstName] = useState("");
  const [regLastName, setRegLastName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const requestedMode = searchParams.get("mode");
    if (requestedMode === "register") {
      setMode("register");
      setError("");
      return;
    }
    setMode("login");
    setError("");
  }, [searchParams]);

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    setError("");
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await login(email, password);
      navigate("/dashboard");
    } catch {
      setError("Email o contrasena incorrectos");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError("");

    if (regPassword !== regConfirm) {
      setError("Las contrasenas no coinciden");
      return;
    }

    setLoading(true);
    try {
      await register(regEmail, regPassword, regConfirm, regFirstName, regLastName);
      navigate("/dashboard");
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        setError("Este email ya esta registrado");
      } else {
        setError("Error al crear la cuenta. Intentalo de nuevo.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(34,211,238,0.18),_transparent_28%),radial-gradient(circle_at_88%_14%,_rgba(245,158,11,0.14),_transparent_22%),linear-gradient(135deg,_#082f49_0%,_#0f172a_45%,_#111827_100%)] px-4 py-4 text-slate-50 sm:px-5 lg:px-6">
      <div className="mx-auto flex h-full max-w-7xl items-center">
        <div className="grid h-full w-full items-center gap-5 lg:grid-cols-[1.06fr_0.94fr] lg:gap-6">
          <section className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-white/6 p-5 shadow-2xl shadow-slate-950/35 backdrop-blur md:p-6 lg:p-7">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent" />
            <div className="absolute -left-10 top-8 h-32 w-32 rounded-full bg-cyan-400/15 blur-3xl" />
            <div className="absolute bottom-0 right-0 h-40 w-40 rounded-full bg-amber-400/10 blur-3xl" />

            <div className="relative space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-cyan-100">
                <TrainingBoardIcon />
                Performance Platform
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {identityBadges.map((badge) => (
                    <span key={badge} className="rounded-full border border-white/10 bg-slate-950/35 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-slate-300">
                      {badge}
                    </span>
                  ))}
                </div>

                <div className="max-w-3xl space-y-3">
                  <h1 className="text-3xl font-semibold leading-tight text-white md:text-4xl lg:text-[3rem]">
                    Identifica la plataforma al instante y entra con una vista mas potente.
                  </h1>
                  <p className="max-w-2xl text-sm leading-6 text-slate-200/88 md:text-[15px]">
                    Analiza ejercicio a traves de metricas de Garmin e Intervals y transforma cada sesion en decisiones claras para atleta y coach.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {platformBanners.map((banner) => (
                  <div key={banner.title} className="rounded-[1.45rem] border border-white/10 bg-slate-950/35 p-4">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-500 text-slate-950">
                      <banner.Icon />
                    </div>
                    <h2 className="mt-3 text-sm font-semibold text-white">{banner.title}</h2>
                    <p className="mt-1.5 text-sm leading-5 text-slate-300">{banner.text}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 xl:grid-cols-[0.95fr_1.05fr]">
                <div className="rounded-[1.55rem] border border-white/10 bg-slate-950/35 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Flujo de gestion</p>
                  <div className="mt-3 space-y-2.5">
                    {workflowSteps.map((step, index) => (
                      <div key={step} className="flex gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-blue-500 text-xs font-semibold text-slate-950">
                          0{index + 1}
                        </div>
                        <p className="text-sm leading-5 text-slate-200">{step}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-[1.55rem] border border-white/10 bg-gradient-to-br from-cyan-400/14 via-transparent to-amber-300/14 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-cyan-100">Graficas de ejemplo</p>
                      <h2 className="mt-1.5 text-lg font-semibold text-white">PMC, sueno y HRV en una sola vista</h2>
                    </div>
                    <div className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-200">
                      Live preview
                    </div>
                  </div>

                  <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
                    <div className="rounded-2xl border border-white/10 bg-slate-950/30 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white">PMC</p>
                        <span className="text-[11px] text-cyan-200">TSB +8</span>
                      </div>
                      <div className="mt-2 rounded-xl bg-slate-950/45 px-2 py-1.5">
                        <TrendLine values={pmcTrend} color="#22d3ee" />
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-slate-950/30 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white">Sueno</p>
                        <span className="text-[11px] text-emerald-200">7.6 h</span>
                      </div>
                      <div className="mt-2 rounded-xl bg-slate-950/45 px-2 py-1.5">
                        <TrendLine values={sleepTrend} color="#34d399" />
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-slate-950/30 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white">HRV</p>
                        <span className="text-[11px] text-amber-200">65 ms</span>
                      </div>
                      <div className="mt-2 rounded-xl bg-slate-950/45 px-2 py-1.5">
                        <TrendLine values={hrvTrend} color="#f59e0b" />
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {trackedMetrics.map((metric) => (
                      <span key={metric} className="rounded-full border border-white/10 bg-slate-950/30 px-2.5 py-1 text-[11px] font-medium text-slate-200">
                        {metric}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="flex items-center justify-center">
            <Card className="w-full max-w-md rounded-[2rem] border-white/10 bg-slate-950/70 text-slate-50 shadow-2xl shadow-slate-950/40 backdrop-blur">
              <CardHeader className="space-y-2.5 pb-3">
                <div className="inline-flex w-fit items-center rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-1 text-xs font-medium text-amber-100">
                  Acceso a atletas y planificacion
                </div>
                <CardTitle className="text-3xl text-white">
                  {mode === "login" ? "Iniciar sesion" : "Crear cuenta"}
                </CardTitle>
                <CardDescription className="text-slate-300">
                  Entra para revisar rendimiento, gestionar entrenamiento con IA y analizar metricas sincronizadas desde Garmin e Intervals.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 rounded-2xl border border-white/10 bg-white/5 p-1 text-sm">
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className={`rounded-[0.9rem] px-4 py-2.5 font-medium transition ${
                      mode === "login"
                        ? "bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-lg shadow-cyan-950/30"
                        : "text-slate-300 hover:bg-white/5"
                    }`}
                  >
                    Iniciar sesion
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode("register")}
                    className={`rounded-[0.9rem] px-4 py-2.5 font-medium transition ${
                      mode === "register"
                        ? "bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 shadow-lg shadow-cyan-950/30"
                        : "text-slate-300 hover:bg-white/5"
                    }`}
                  >
                    Crear cuenta
                  </button>
                </div>

                {mode === "login" ? (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="email" className="text-slate-200">
                        Email
                      </Label>
                      <Input
                        id="email"
                        type="email"
                        placeholder="correo@equipo.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        autoComplete="email"
                        className="h-11 rounded-2xl border-white/15 bg-slate-950/40 text-slate-50 placeholder:text-slate-400"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="password" className="text-slate-200">
                        Contrasena
                      </Label>
                      <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
                    </div>

                    {error && <p className="text-sm text-rose-300">{error}</p>}

                    <Button type="submit" className="h-11 w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 hover:from-cyan-300 hover:to-blue-400" disabled={loading}>
                      {loading ? "Accediendo..." : "Entrar en la plataforma"}
                    </Button>
                  </form>
                ) : (
                  <form onSubmit={handleRegister} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="reg-first" className="text-slate-200">
                          Nombre
                        </Label>
                        <Input
                          id="reg-first"
                          type="text"
                          value={regFirstName}
                          onChange={(e) => setRegFirstName(e.target.value)}
                          required
                          autoComplete="given-name"
                          className="h-11 rounded-2xl border-white/15 bg-slate-950/40 text-slate-50"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="reg-last" className="text-slate-200">
                          Apellidos
                        </Label>
                        <Input
                          id="reg-last"
                          type="text"
                          value={regLastName}
                          onChange={(e) => setRegLastName(e.target.value)}
                          required
                          autoComplete="family-name"
                          className="h-11 rounded-2xl border-white/15 bg-slate-950/40 text-slate-50"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="reg-email" className="text-slate-200">
                        Email
                      </Label>
                      <Input
                        id="reg-email"
                        type="email"
                        placeholder="correo@equipo.com"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        required
                        autoComplete="email"
                        className="h-11 rounded-2xl border-white/15 bg-slate-950/40 text-slate-50 placeholder:text-slate-400"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="reg-password" className="text-slate-200">
                        Contrasena
                      </Label>
                      <PasswordInput id="reg-password" value={regPassword} onChange={setRegPassword} autoComplete="new-password" />
                      <p className="text-xs text-slate-400">Minimo 8 caracteres</p>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="reg-confirm" className="text-slate-200">
                        Confirmar contrasena
                      </Label>
                      <PasswordInput id="reg-confirm" value={regConfirm} onChange={setRegConfirm} autoComplete="new-password" />
                    </div>

                    {error && <p className="text-sm text-rose-300">{error}</p>}

                    <Button type="submit" className="h-11 w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 hover:from-cyan-300 hover:to-blue-400" disabled={loading}>
                      {loading ? "Creando cuenta..." : "Crear acceso de prueba"}
                    </Button>

                    <p className="text-center text-xs leading-6 text-slate-400">
                      La cuenta nueva dispone de 5 dias de acceso de prueba. Contacta con el administrador para activar acceso permanente.
                    </p>
                  </form>
                )}
              </CardContent>
            </Card>
          </section>
        </div>
      </div>
    </div>
  );
}
