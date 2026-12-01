import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, Plus } from 'lucide-react';
import { ViewTab } from '../types';

interface OverviewFlowViewProps {
  onSelectTab: (tab: ViewTab) => void;
}

interface Packet {
  x: number;
  y: number;
  targetY: number;
  vx: number;
  allow: boolean;
  decided: boolean;
  latency: number;
  user: string;
}

interface FlowStep {
  step: number;
  title: string;
  module: string;
  actor: string;
  summary: string;
  example: string;
}

const NINE_STEPS: FlowStep[] = [
  {
    step: 1,
    title: 'User Request Ingress',
    module: 'nginx / cmd/proxy',
    actor: 'User / Client -> Ingress Proxy Core',
    summary:
      'Client sends an HTTPS request on port 443 carrying an Authorization Bearer token and an ES256 device posture header.',
    example: `GET https://localhost/backend-a/data\nAuthorization: Bearer eyJhbGciOiJSUzI1NiIs...\nX-Device-Posture: eyJhbGciOiJFUzI1NiIs...`,
  },
  {
    step: 2,
    title: 'OIDC Authentication (Keycloak)',
    module: 'internal/auth',
    actor: 'OIDC Auth Module (Keycloak :8080)',
    summary:
      'Keycloak authenticates users in realm "zt" (alice = admin, bob = viewer) and issues an asymmetrically signed RS256 JWT.',
    example: `POST http://keycloak:8080/realms/zt/protocol/openid-connect/token\n-> Issues RS256 access_token with realm roles`,
  },
  {
    step: 3,
    title: 'Token & Device Posture Validation',
    module: 'internal/auth + internal/posture',
    actor: 'Ingress Proxy Core',
    summary:
      'Proxy verifies the Keycloak JWT against cached JWKS public keys, strips spoofable X-User headers, and verifies the ES256 laptop health token.',
    example: `Verified User: alice (admin)\nPosture: disk_encrypted=true, firewall_on=true, patch_age=5d`,
  },
  {
    step: 4,
    title: 'Policy Evaluation (OPA)',
    module: 'internal/policy',
    actor: 'Policy Engine Module (OPA :8181)',
    summary:
      'Proxy queries Open Policy Agent (or its in-memory TTL cache) to check geo allowlist, device health, role, method, path, and business hours.',
    example: `POST http://opa:8181/v1/data/zt/authz\nChecks: policies/authz.rego + policies/data.json`,
  },
  {
    step: 5,
    title: 'Fail-Closed Decision Gate',
    module: 'cmd/proxy',
    actor: 'Ingress Proxy Core',
    summary:
      'Binary enforcement point. Only explicit allow == true proceeds. Any denial or OPA outage immediately halts the request with HTTP 403.',
    example: `Decision: ALLOW (0 denials) -> proceed to mTLS\nOr: 403 Forbidden {"policy_id":"disk-not-encrypted"}`,
  },
  {
    step: 6,
    title: 'mTLS Connection to Backend',
    module: 'internal/mtls',
    actor: 'mTLS Tunnel Module -> Backend Services',
    summary:
      'Proxy opens a mutual TLS 1.3 tunnel to backend-a or backend-b using hot-reloading proxy-client.crt verified by the internal CA.',
    example: `Client Cert: certs/mtls/proxy-client.crt (CN=doorman-proxy)\nServer Cert: certs/mtls/backend-a.crt`,
  },
  {
    step: 7,
    title: 'Backend Response (over mTLS)',
    module: 'backends/main.go',
    actor: 'Backend Services -> Ingress Proxy Core',
    summary:
      'Protected microservice verifies the proxy client certificate, reads trusted X-User / X-Roles headers, and returns JSON over the encrypted tunnel.',
    example: `200 OK {"backend":"backend-a","headers":{"X-User":"alice"}}`,
  },
  {
    step: 8,
    title: 'Client Response Returned',
    module: 'cmd/proxy -> nginx',
    actor: 'Ingress Proxy Core -> User / Client',
    summary:
      'Proxy streams the clean HTTP response back through Nginx to the user, keeping total added p95 latency under 12.00 ms.',
    example: `HTTP/1.1 200 OK (added proxy latency ~7.34 ms p95)`,
  },
  {
    step: 9,
    title: 'Async Audit Logging & Metrics',
    module: 'internal/audit',
    actor: 'Audit Logger Module (:9090 / audit.jsonl)',
    summary:
      'A non-blocking background worker writes the full decision record (user, decision, policy_id, step, latencies) to audit-logs/audit.jsonl and updates Prometheus.',
    example: `{"user":"alice","decision":"allow","step":6,"opa_ms":0.81}`,
  },
];

export const OverviewFlowView: React.FC<OverviewFlowViewProps> = ({ onSelectTab }) => {
  const heroRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const packetsRef = useRef<Packet[]>([]);
  const pausedRef = useRef(false);
  const isVisibleRef = useRef(true);

  const [paused, setPaused] = useState(false);
  const [liveStats, setLiveStats] = useState({ p95: 7.34, allowed: 142, denied: 29 });
  const [activeStep, setActiveStep] = useState<number>(1);
  const [autoWalk, setAutoWalk] = useState<boolean>(false);

  // Subtle entrance reveal
  useEffect(() => {
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.hero-line-inner', {
          yPercent: 105,
          duration: 0.85,
          stagger: 0.08,
          ease: 'expo.out',
          clearProps: 'transform',
        });
      });
    }, heroRef);
    return () => ctx.revert();
  }, []);

  // Auto-walk 9 steps when toggled
  useEffect(() => {
    if (!autoWalk) return;
    const id = window.setInterval(() => {
      setActiveStep((s) => (s >= NINE_STEPS.length ? 1 : s + 1));
    }, 2400);
    return () => window.clearInterval(id);
  }, [autoWalk]);

  // Pause oscilloscope RAF when offscreen
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        isVisibleRef.current = entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Live Packet Gate Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let lastSpawn = 0;
    let lastTick = 0;

    const spawnPacket = () => {
      const allow = Math.random() > 0.24;
      packetsRef.current.push({
        x: 16,
        y: height * 0.5 + (Math.random() - 0.5) * 28,
        targetY: allow ? height * 0.28 : height * 0.72,
        vx: 2.2 + Math.random() * 1.2,
        allow,
        decided: false,
        latency: allow ? 5.9 + Math.random() * 4.2 : 1.15,
        user: allow ? 'alice' : Math.random() > 0.5 ? 'bob' : 'anon',
      });
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    for (let i = 0; i < 5; i++) {
      spawnPacket();
      packetsRef.current[i].x = 40 + i * 70;
    }

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      if (!isVisibleRef.current || width <= 0 || height <= 0) return;

      const gateX = width * 0.47;
      const midY = height * 0.5;
      const allowY = height * 0.28;
      const denyY = height * 0.72;

      if (!pausedRef.current && now - lastSpawn > 580) {
        spawnPacket();
        lastSpawn = now;
      }

      ctx.fillStyle = '#0E0F10';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(244, 243, 238, 0.05)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < width; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 0; gy < height; gy += 32) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(244, 243, 238, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(20, midY);
      ctx.lineTo(gateX, midY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(42, 199, 138, 0.45)';
      ctx.beginPath();
      ctx.moveTo(gateX, midY);
      ctx.bezierCurveTo(gateX + 55, midY, gateX + 65, allowY, width - 20, allowY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(230, 59, 46, 0.45)';
      ctx.beginPath();
      ctx.moveTo(gateX, midY);
      ctx.bezierCurveTo(gateX + 55, midY, gateX + 65, denyY, width - 20, denyY);
      ctx.stroke();

      ctx.fillStyle = '#161719';
      ctx.strokeStyle = '#4A4D52';
      ctx.lineWidth = 1;
      const boxW = 90;
      const boxH = 104;
      ctx.fillRect(gateX - boxW / 2, midY - boxH / 2, boxW, boxH);
      ctx.strokeRect(gateX - boxW / 2, midY - boxH / 2, boxW, boxH);

      ctx.fillStyle = '#F4F3EE';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('DOORMAN', gateX, midY - 12);
      ctx.fillStyle = '#C8C4BA';
      ctx.font = '400 9px "JetBrains Mono", monospace';
      ctx.fillText('OIDC + OPA', gateX, midY + 4);
      ctx.fillStyle = '#2AC78A';
      ctx.fillText('FAIL-CLOSED', gateX, midY + 20);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#C8C4BA';
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillText('HTTPS :443', 18, midY - 20);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#2AC78A';
      ctx.fillText('200 mTLS', width - 18, allowY - 12);
      ctx.fillStyle = '#E63B2E';
      ctx.fillText('403 DENY', width - 18, denyY + 20);

      const next: Packet[] = [];
      for (const p of packetsRef.current) {
        if (!pausedRef.current) {
          p.x += p.vx;
          if (!p.decided && p.x >= gateX) {
            p.decided = true;
            if (now - lastTick > 180) {
              lastTick = now;
              setLiveStats((prev) => ({
                p95: parseFloat((p.allow ? p.latency : prev.p95).toFixed(2)),
                allowed: prev.allowed + (p.allow ? 1 : 0),
                denied: prev.denied + (p.allow ? 0 : 1),
              }));
            }
          }
          p.y += ((p.decided ? p.targetY : midY) - p.y) * 0.085;
        }
        if (p.x < width - 16) {
          next.push(p);
          ctx.fillStyle = !p.decided ? '#F4F3EE' : p.allow ? '#2AC78A' : '#E63B2E';
          ctx.fillRect(p.x - 3.5, p.y - 3.5, 7, 7);
          ctx.fillStyle = 'rgba(244, 243, 238, 0.85)';
          ctx.font = '400 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(p.user, p.x, p.y - 8);
        }
      }
      packetsRef.current = next;
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const handleBurst = () => {
    const h = canvasRef.current?.getBoundingClientRect().height || 300;
    for (let i = 0; i < 8; i++) {
      const allow = i % 3 !== 0;
      packetsRef.current.push({
        x: 12 + i * 10,
        y: h * 0.5 + (Math.random() - 0.5) * 28,
        targetY: allow ? h * 0.28 : h * 0.72,
        vx: 2.7 + Math.random() * 1.4,
        allow,
        decided: false,
        latency: allow ? 6.2 + Math.random() * 4.5 : 1.15,
        user: allow ? 'alice' : 'bob',
      });
    }
  };

  const togglePause = () => {
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
  };

  const currentStep = NINE_STEPS.find((s) => s.step === activeStep) || NINE_STEPS[0];
  const progressFraction = (activeStep - 1) / (NINE_STEPS.length - 1);

  return (
    <div ref={heroRef} className="space-y-16">
      {/* Spacious Editorial Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between py-2">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#3D3C38] mb-6">
              ZERO-TRUST IDENTITY-AWARE INGRESS PROXY · GO 1.22
            </div>

            <h1 className="font-serif text-[clamp(3rem,6.2vw,5.5rem)] leading-[0.95] tracking-[-0.03em] text-[#141413] mb-8">
              <span className="block overflow-hidden pb-1">
                <span className="hero-line-inner block">Zero Trust.</span>
              </span>
              <span className="block overflow-hidden pb-2">
                <span className="hero-line-inner block">
                  <em className="italic font-normal">Twelve</em> Milliseconds.
                </span>
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#3D3C38] mb-10">
              <strong className="font-semibold text-[#141413]">Doorman</strong> authenticates every
              request with Keycloak OIDC, checks ES256 laptop health posture, evaluates OPA Rego
              rules, and forwards approved traffic over mutual TLS — all under a 12 ms p95 SLA.
            </p>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onSelectTab('sandbox')}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#141413] text-[#F4F3EE] font-mono text-xs font-semibold uppercase tracking-[0.12em] hover:bg-[#1B7F5C] transition-colors"
              >
                <span>Open Live Sandbox</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('policy')}
                className="inline-flex items-center gap-2 px-6 py-3.5 border border-[#141413] text-[#141413] font-mono text-xs font-semibold uppercase tracking-[0.12em] hover:bg-[#EAE8E0] transition-colors"
              >
                <span>Open Policy Tester</span>
              </button>
            </div>
          </div>

          {/* 4-cell KPI bar */}
          <div className="mt-12 pt-8 border-t border-[#C9C5BA] grid grid-cols-2 sm:grid-cols-4 gap-6 font-mono">
            <div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#3D3C38]">SLA Target</div>
              <div className="text-lg font-semibold tabular-nums text-[#141413] mt-1">&lt; 12.00 ms</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#3D3C38]">Peak Load</div>
              <div className="text-lg font-semibold tabular-nums text-[#141413] mt-1">7,820 rps</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#3D3C38]">Posture</div>
              <div className="text-lg font-semibold text-[#141413] mt-1">ES256 P-256</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#3D3C38]">Policy Mode</div>
              <div className="text-lg font-semibold text-[#E63B2E] mt-1">Fail-Closed</div>
            </div>
          </div>
        </div>

        {/* Right Live Packet Oscilloscope */}
        <div className="lg:col-span-5 bg-[#0E0F10] text-[#F4F3EE] border border-[#2A2D31] p-6 flex flex-col justify-between gap-5">
          <div className="flex items-center justify-between pb-4 border-b border-[#2A2D31]">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#C8C4BA]">
                Live Gate Telemetry
              </div>
              <div className="font-mono text-sm font-semibold text-[#F4F3EE] mt-0.5">
                Packet Inspection Stream
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleBurst}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#3A3D42] hover:border-[#F4F3EE] font-mono text-[11px] text-[#F4F3EE]"
              >
                <Plus className="w-3 h-3" />
                <span>Burst</span>
              </button>
              <button
                type="button"
                onClick={togglePause}
                aria-label={paused ? 'Resume stream' : 'Pause stream'}
                className="inline-flex items-center px-2.5 py-1.5 border border-[#3A3D42] hover:border-[#F4F3EE] text-[#F4F3EE]"
              >
                {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              </button>
            </div>
          </div>

          <div className="h-[260px] border border-[#2A2D31] bg-[#0E0F10]">
            <canvas ref={canvasRef} className="w-full h-full block" />
          </div>

          <div className="grid grid-cols-3 border border-[#2A2D31] divide-x divide-[#2A2D31] bg-[#161719] font-mono">
            <div className="p-3.5">
              <div className="text-[10px] uppercase text-[#C8C4BA]">Gate p95</div>
              <div className="text-base font-semibold tabular-nums text-[#2AC78A] mt-1">
                {liveStats.p95.toFixed(2)} ms
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[10px] uppercase text-[#C8C4BA]">Allow</div>
              <div className="text-base font-semibold tabular-nums text-[#F4F3EE] mt-1">
                {liveStats.allowed}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[10px] uppercase text-[#C8C4BA]">Blocked</div>
              <div className="text-base font-semibold tabular-nums text-[#E63B2E] mt-1">
                {liveStats.denied}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 9-Step Architecture Diagram Walkthrough */}
      <section className="bg-[#0E0F10] text-[#F4F3EE] border border-[#2A2D31] p-8 lg:p-10 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#2A2D31]">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#C8C4BA] mb-2">
              END-TO-END ARCHITECTURE FLOW (STEPS 01 – 09)
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#F4F3EE]">
              Follow a Request Across All <em className="italic font-normal text-[#2AC78A]">9</em> Hops.
            </h2>
          </div>

          <div className="flex items-center gap-3 font-mono text-xs">
            <div className="flex border border-[#2A2D31] divide-x divide-[#2A2D31] bg-[#161719]">
              <button
                type="button"
                onClick={() => {
                  setAutoWalk(false);
                  setActiveStep((s) => (s <= 1 ? NINE_STEPS.length : s - 1));
                }}
                className="px-3 py-2 text-[#F4F3EE] hover:bg-[#26282B] inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>PREV</span>
              </button>
              <span className="px-3 py-2 tabular-nums text-[#2AC78A] font-semibold">
                0{activeStep} / 0{NINE_STEPS.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAutoWalk(false);
                  setActiveStep((s) => (s >= NINE_STEPS.length ? 1 : s + 1));
                }}
                className="px-3 py-2 text-[#F4F3EE] hover:bg-[#26282B] inline-flex items-center gap-1"
              >
                <span>NEXT</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAutoWalk((v) => !v)}
              className={`px-3.5 py-2 border inline-flex items-center gap-2 ${
                autoWalk
                  ? 'border-[#2AC78A] bg-[#122E24] text-[#2AC78A] font-semibold'
                  : 'border-[#3A3D42] bg-[#161719] text-[#F4F3EE] hover:border-[#F4F3EE]'
              }`}
            >
              {autoWalk ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{autoWalk ? 'PAUSE' : 'AUTO-WALK'}</span>
            </button>
          </div>
        </div>

        {/* 9-Node Progress Rail */}
        <div className="overflow-x-auto pb-2">
          <div className="min-w-[740px] relative pt-2">
            <svg className="w-full h-6 overflow-visible" viewBox="0 0 1000 24" preserveAspectRatio="none">
              <line x1="30" y1="12" x2="970" y2="12" stroke="#2A2D31" strokeWidth="2" />
              <line
                x1="30"
                y1="12"
                x2={30 + progressFraction * 940}
                y2="12"
                stroke="#2AC78A"
                strokeWidth="2"
                className="transition-all duration-300"
              />
            </svg>
            <div className="grid grid-cols-9 gap-1 -mt-6 relative z-10">
              {NINE_STEPS.map((st) => {
                const isSel = st.step === activeStep;
                const isDone = st.step <= activeStep;
                return (
                  <button
                    key={st.step}
                    type="button"
                    onClick={() => {
                      setAutoWalk(false);
                      setActiveStep(st.step);
                    }}
                    className="flex flex-col items-center text-center group"
                  >
                    <span
                      className={`w-6 h-6 flex items-center justify-center font-mono text-[11px] font-semibold border transition-all ${
                        isSel
                          ? 'bg-[#2AC78A] text-[#0E0F10] border-[#2AC78A] scale-110'
                          : isDone
                            ? 'bg-[#161719] text-[#2AC78A] border-[#2AC78A]'
                            : 'bg-[#0E0F10] text-[#C8C4BA] border-[#3A3D42]'
                      }`}
                    >
                      {st.step}
                    </span>
                    <span
                      className={`mt-2 font-mono text-[10px] leading-tight ${
                        isSel ? 'text-[#F4F3EE] font-semibold' : 'text-[#C8C4BA]'
                      }`}
                    >
                      {st.title.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Clean Step Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2">
          <div className="lg:col-span-6 space-y-4">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#2AC78A] font-semibold">
              STEP 0{currentStep.step} · {currentStep.actor}
            </div>
            <h3 className="font-serif text-3xl text-[#F4F3EE]">{currentStep.title}</h3>
            <p className="font-sans text-sm text-[#E2DFD7] leading-relaxed">
              {currentStep.summary}
            </p>
            <div className="font-mono text-xs text-[#C8C4BA]">
              Package: <code className="text-[#F4F3EE]">{currentStep.module}</code>
            </div>
          </div>

          <div className="lg:col-span-6 border border-[#2A2D31] bg-[#161719] p-5 flex flex-col justify-center">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#C8C4BA] mb-2">
              Concrete Example
            </div>
            <pre className="font-mono text-xs text-[#F4F3EE] overflow-x-auto whitespace-pre-wrap leading-relaxed">
              {currentStep.example}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
};
