import { Link, Navigate } from "react-router-dom";
import { useAuthStore } from "@/shared/auth.store";
import { Button } from "@/shared/components/ui/button";

// ─── Icons ──────────────────────────────────────────────────────────────────

function BikeIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="6.5" cy="17.5" r="3.5" />
      <circle cx="17.5" cy="17.5" r="3.5" />
      <path d="M10 6h3l2.5 5.5" />
      <path d="M9.5 17.5 13 11h3.5" />
      <path d="M8.5 8.5 11 11" />
      <path d="M6.5 17.5 10 6" />
    </svg>
  );
}

function HeartIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </svg>
  );
}

function ZapIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

const stats = [
  { label: "Atletas", value: "40+", icon: <HeartIcon className="h-5 w-5" />, tone: "from-rose-400/20 to-pink-500/10 border-rose-400/20", iconColor: "text-rose-300" },
  { label: "Sesiones analizadas", value: "4.800+", icon: <ZapIcon className="h-5 w-5" />, tone: "from-amber-400/20 to-orange-500/10 border-amber-400/20", iconColor: "text-amber-300" },
];

const disciplines = [
  { name: "Ciclismo", bar: 94 },
  { name: "Running", bar: 78 },
  { name: "Triathlon", bar: 61 },
  { name: "MTB", bar: 55 },
  { name: "Natacion", bar: 42 },
];

// ─── Main Component ──────────────────────────────────────────────────────────

export default function LandingPage() {
  const user = useAuthStore((s) => s.user);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <>

      <div className="min-h-screen overflow-x-hidden bg-[linear-gradient(135deg,_#050d1a_0%,_#0a1628_40%,_#0d1f35_70%,_#080e1c_100%)] text-slate-50">

        {/* ── Navbar ── */}
        <header className="sticky top-0 z-40 border-b border-white/5 bg-[#050d1a]/80 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
            {/* NTT Brand */}
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 px-3 py-1.5">
                <span className="text-sm font-black tracking-widest text-white">NTT</span>
              </div>
              <div>
                <p className="text-sm font-semibold leading-none text-white">Health &amp; Sport</p>
                <p className="mt-0.5 text-[10px] uppercase tracking-[0.2em] text-slate-500">Performance Hub</p>
              </div>
            </div>

            {/* Nav actions */}
            <div className="flex items-center gap-3">
              <Button asChild className="h-9 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
                <Link to="/login">Acceder</Link>
              </Button>
            </div>
          </div>
        </header>

        {/* ── Hero ── */}
        <section className="relative overflow-hidden px-4 pb-16 pt-16 sm:px-6 lg:px-8 lg:pb-24 lg:pt-24">
          {/* Decorative blobs */}
          <div className="pointer-events-none absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-cyan-500/10 blur-[120px]" />
          <div className="pointer-events-none absolute right-0 top-0 h-80 w-80 rounded-full bg-blue-600/12 blur-[100px]" />
          <div className="pointer-events-none absolute bottom-0 left-0 h-72 w-72 rounded-full bg-violet-500/8 blur-[100px]" />

          <div className="relative mx-auto max-w-7xl">
            <div className="grid gap-12 lg:grid-cols-2 lg:items-center">

              {/* Left — copy */}
              <div className="space-y-8">
                <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/8 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.22em] text-cyan-200">
                  <ZapIcon className="h-3.5 w-3.5" />
                  NTT Health &amp; Sport — Plataforma oficial
                </div>

                <h1 className="text-5xl font-bold leading-[1.08] tracking-tight text-white md:text-6xl lg:text-7xl">
                  Rendimiento.<br />
                  <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-blue-400 bg-clip-text text-transparent">
                    Datos reales.
                  </span><br />
                  <span className="text-slate-300">Ciencia aplicada.</span>
                </h1>

                <p className="max-w-xl text-base leading-8 text-slate-300/90 md:text-lg">
                  Plataforma integral de salud y deporte para atletas y entrenadores. Analiza carga, planifica entrenamientos y comparte conocimiento con la comunidad NTT.
                </p>

                <div className="flex flex-wrap gap-3">
                  <Button asChild className="h-12 rounded-2xl bg-primary px-7 text-base font-semibold text-primary-foreground shadow-lg shadow-cyan-500/25 hover:bg-primary/90">
                    <Link to="/login">
                      <BikeIcon className="mr-2 h-5 w-5" />
                      Plataforma de ciclismo
                    </Link>
                  </Button>
                </div>
              </div>

              {/* Right — stats grid */}
              <div className="grid grid-cols-2 gap-4">
                {stats.map((s) => (
                  <div key={s.label} className={`rounded-[1.5rem] border bg-gradient-to-br p-5 ${s.tone}`}>
                    <div className={`mb-3 ${s.iconColor}`}>{s.icon}</div>
                    <p className="text-3xl font-bold text-white">{s.value}</p>
                    <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-400">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ── Manifiesto ── */}
        <section className="px-4 pb-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="relative overflow-hidden rounded-[1.75rem] border border-cyan-400/20 bg-gradient-to-br from-cyan-500/10 via-white/[0.03] to-transparent p-6 md:p-10">
              <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-cyan-400/10 blur-[90px]" />
              <div className="relative">
                <span className="inline-flex items-center gap-2 rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-200">
                  Manifiesto
                </span>
                <h2 className="mt-4 text-2xl font-bold uppercase leading-tight tracking-tight text-white md:text-3xl">
                  Plataforma de entrenamiento gratuita para siempre
                </h2>
                <p className="mt-4 max-w-4xl text-base leading-8 text-slate-300/90">
                  Sube tus datos y analízalos como quieras. El proyecto es de{" "}
                  <strong className="font-semibold uppercase tracking-wide text-cyan-300">libre desarrollo</strong>:
                  sugiere al administrador cualquier mejora. Si quieres entrenar, puedes hacerlo: seguimos
                  añadiendo <strong className="font-semibold text-white">control, calendario y planificación</strong>.
                </p>
                <p className="mt-3 max-w-4xl text-base leading-8 text-slate-300/90">
                  También puedes entrenar con IA: agentes con{" "}
                  <strong className="font-semibold uppercase tracking-wide text-cyan-300">
                    base de conocimiento científico actualizado
                  </strong>{" "}
                  que determinan qué tipo de entrenamiento encaja con tus necesidades.
                </p>
                <p className="mt-6 border-t border-white/10 pt-6 text-lg font-semibold uppercase leading-relaxed tracking-wide text-amber-300 md:text-xl">
                  ¿Eres entrenador y necesitas una plataforma? Has llegado al sitio correcto. Deja de
                  planificar con fundamentos del pasado:{" "}
                  <span className="text-white">el FTP tiene 30 años.</span>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Disciplines bar ── */}
        <section className="border-y border-white/5 bg-white/2 px-4 py-10 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <p className="mb-6 text-xs uppercase tracking-[0.25em] text-slate-500">Disciplinas</p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {disciplines.map((d) => (
                <div key={d.name} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-200">{d.name}</span>
                    <span className="text-xs text-slate-500">{d.bar}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${d.bar}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Plataforma de ciclismo ── */}
        <section className="px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="mx-auto max-w-3xl">
            <div className="group relative overflow-hidden rounded-[2rem] border border-cyan-400/15 bg-gradient-to-br from-cyan-400/8 via-transparent to-blue-600/8 p-8 transition hover:border-cyan-400/30">
              <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-cyan-400/8 blur-3xl transition group-hover:bg-cyan-400/14" />
              <div className="relative space-y-5">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-500 text-primary-foreground shadow-lg shadow-cyan-500/30">
                  <BikeIcon className="h-7 w-7" />
                </div>
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-cyan-400">Plataforma principal</p>
                  <h3 className="mt-2 text-2xl font-bold text-white">Ciclismo &amp; Rendimiento</h3>
                  <p className="mt-3 text-sm leading-7 text-slate-300">
                    Analisis de potencia, TSS, carga y zonas. Planificacion de bloques con IA, informes automaticos y exportacion a Garmin Connect. Datos en tiempo real desde Garmin e Intervals.icu.
                  </p>
                </div>
                <ul className="space-y-2 text-sm text-slate-300">
                  {["Dashboard de metricas en tiempo real", "Planificacion con IA y contexto historico", "Sincronizacion Garmin + Intervals.icu", "Informes PDF y exportacion de series"].map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Button asChild className="h-11 w-full rounded-2xl bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary/90">
                  <Link to="/login">Acceder a la plataforma</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* ── Footer ── */}
        <footer className="border-t border-white/5 px-4 py-8 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 px-2.5 py-1">
                <span className="text-xs font-black tracking-widest text-white">NTT</span>
              </div>
              <span className="text-sm text-slate-500">Health &amp; Sport Performance Hub</span>
            </div>
            <p className="text-xs text-slate-600">© 2026 NTT. Plataforma de uso interno.</p>
          </div>
        </footer>
      </div>
    </>
  );
}
