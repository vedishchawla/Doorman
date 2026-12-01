import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { dispatchLiveRequest } from '../api';
import { SimulationResult, ViewTab } from '../types';

interface LiveSandboxViewProps {
  onRequestComplete?: () => void;
  onSelectTab: (tab: ViewTab) => void;
}

interface PresetScenario {
  id: string;
  label: string;
  tag: string;
  description: string;
  user: string;
  posture: string;
  target: string;
  method: string;
  expectAllow: boolean;
}

const PRESETS: PresetScenario[] = [
  {
    id: 'alice-backend-a',
    label: 'Alice (Admin) -> Backend A',
    tag: '200 ALLOW',
    description: 'Admin + compliant device + valid OPA rule -> mTLS forwarded to Backend A.',
    user: 'alice',
    posture: 'compliant',
    target: '/backend-a/',
    method: 'GET',
    expectAllow: true,
  },
  {
    id: 'alice-backend-b',
    label: 'Alice (Admin) -> Backend B',
    tag: '200 ALLOW',
    description: 'Cross-service routing over verified mTLS channel to Backend B.',
    user: 'alice',
    posture: 'compliant',
    target: '/backend-b/',
    method: 'GET',
    expectAllow: true,
  },
  {
    id: 'alice-unencrypted-disk',
    label: 'Alice -> Unencrypted Disk',
    tag: '403 STEP 4',
    description: 'Valid admin login, but ES256 posture reports unencrypted disk -> denied.',
    user: 'alice',
    posture: 'unhealthy_disk',
    target: '/backend-a/',
    method: 'GET',
    expectAllow: false,
  },
  {
    id: 'bob-admin',
    label: 'Bob (Viewer) -> /backend-a/admin',
    tag: '403 STEP 4',
    description: 'RBAC denial: viewer role is blocked from accessing /admin paths.',
    user: 'bob',
    posture: 'compliant',
    target: '/backend-a/admin',
    method: 'GET',
    expectAllow: false,
  },
  {
    id: 'missing-posture',
    label: 'Browser Access (Missing Posture)',
    tag: '403 STEP 3',
    description: 'Fail-closed: requests without X-Device-Posture header halt at Step 3.',
    user: 'alice',
    posture: 'missing',
    target: '/backend-a/',
    method: 'GET',
    expectAllow: false,
  },
  {
    id: 'anonymous-attacker',
    label: 'Anonymous Attacker (No Token)',
    tag: '401 STEP 2',
    description: 'Missing OIDC Bearer JWT -> blocked immediately at Step 2.',
    user: 'anonymous',
    posture: 'compliant',
    target: '/backend-a/',
    method: 'GET',
    expectAllow: false,
  },
];

export const LiveSandboxView: React.FC<LiveSandboxViewProps> = ({
  onRequestComplete,
  onSelectTab,
}) => {
  const [user, setUser] = useState('alice');
  const [posture, setPosture] = useState('compliant');
  const [target, setTarget] = useState('/backend-a/');
  const [method, setMethod] = useState('GET');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [selectedStep, setSelectedStep] = useState<number>(1);
  const [copied, setCopied] = useState(false);

  const runDispatch = async (params: {
    user: string;
    posture: string;
    target: string;
    method: string;
  }) => {
    setLoading(true);
    try {
      const res = await dispatchLiveRequest(params);
      setResult(res);
      setSelectedStep(res.decision === 'deny' ? res.step : 6);
      onRequestComplete?.();
    } finally {
      setLoading(false);
    }
  };

  const applyPreset = (p: PresetScenario) => {
    setUser(p.user);
    setPosture(p.posture);
    setTarget(p.target);
    setMethod(p.method);
    runDispatch({ user: p.user, posture: p.posture, target: p.target, method: p.method });
  };

  const handleCopyCurl = async () => {
    if (!result?.curlCommand) return;
    try {
      await navigator.clipboard.writeText(result.curlCommand);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const inspectedStep = result?.steps.find((s) => s.step === selectedStep) || result?.steps[0];

  return (
    <div className="space-y-12">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#C9C5BA]">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#3D3C38] mb-2">
            02 / LIVE TESTING SANDBOX
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#141413]">
            Live Pipeline <em className="italic font-normal">Simulator.</em>
          </h1>
          <p className="font-sans text-sm text-[#3D3C38] mt-3 max-w-xl leading-relaxed">
            Mints real Keycloak RS256 JWTs and ES256 posture tokens, then fires HTTPS traffic
            through Nginx, Doorman Proxy, OPA, and mTLS backends.
          </p>
        </div>
        <span className="font-mono text-[11px] px-3.5 py-2 border border-[#1B7F5C] bg-[#1B7F5C]/10 text-[#1B7F5C] font-semibold self-start lg:self-auto">
          TARGET: https://localhost (NGINX :443 &rarr; PROXY :8080)
        </span>
      </div>

      {/* 6 One-Click Scenarios */}
      <div className="space-y-4">
        <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#3D3C38]">
          1-Click Demo Scenarios
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={loading}
              onClick={() => applyPreset(p)}
              className="text-left p-5 border border-[#C9C5BA] bg-[#EAE8E0]/80 hover:bg-[#EAE8E0] hover:border-[#141413] transition-colors flex flex-col justify-between gap-3 disabled:opacity-60"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="font-sans text-sm font-semibold text-[#141413]">{p.label}</span>
                <span
                  className={`font-mono text-[10px] font-semibold px-2 py-0.5 shrink-0 ${
                    p.expectAllow
                      ? 'bg-[#1B7F5C]/15 text-[#1B7F5C] border border-[#1B7F5C]/40'
                      : 'bg-[#E63B2E]/10 text-[#C8281D] border border-[#E63B2E]/40'
                  }`}
                >
                  {p.tag}
                </span>
              </div>
              <p className="font-sans text-xs text-[#3D3C38] leading-relaxed">{p.description}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Builder + Trace Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Custom Builder */}
        <div className="lg:col-span-4 border border-[#C9C5BA] bg-[#EAE8E0] p-7 space-y-6">
          <div className="font-mono text-xs uppercase tracking-[0.14em] font-semibold text-[#141413] pb-3 border-b border-[#C9C5BA]">
            Custom Request Builder
          </div>

          <div>
            <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#3D3C38] mb-2">
              1. OIDC Identity (Keycloak)
            </label>
            <div className="grid grid-cols-3 border border-[#C9C5BA] divide-x divide-[#C9C5BA] bg-[#F4F3EE]">
              {['alice', 'bob', 'anonymous'].map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUser(u)}
                  className={`py-2.5 font-mono text-xs transition-colors ${
                    user === u
                      ? 'bg-[#141413] text-[#F4F3EE] font-semibold'
                      : 'text-[#3D3C38] hover:text-[#141413]'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#3D3C38] mb-2">
              2. Hardware Posture (ES256)
            </label>
            <div className="grid grid-cols-1 border border-[#C9C5BA] divide-y divide-[#C9C5BA] bg-[#F4F3EE]">
              {[
                { id: 'compliant', label: 'compliant (disk=true, fw=true, 5d)' },
                { id: 'unhealthy_disk', label: 'unhealthy_disk (disk_encrypted=false)' },
                { id: 'unhealthy_firewall', label: 'unhealthy_firewall (firewall_on=false)' },
                { id: 'missing', label: 'missing (omit X-Device-Posture)' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPosture(opt.id)}
                  className={`px-3 py-2.5 text-left font-mono text-[11px] transition-colors ${
                    posture === opt.id
                      ? 'bg-[#141413] text-[#F4F3EE] font-semibold'
                      : 'text-[#3D3C38] hover:text-[#141413]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="sb-target"
                className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#3D3C38] mb-2"
              >
                3. Route
              </label>
              <select
                id="sb-target"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="w-full px-3 py-2 border border-[#C9C5BA] bg-[#F4F3EE] font-mono text-xs text-[#141413]"
              >
                <option value="/backend-a/">/backend-a/</option>
                <option value="/backend-b/">/backend-b/</option>
                <option value="/backend-a/admin">/backend-a/admin</option>
                <option value="/admin/config">/admin/config</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="sb-method"
                className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#3D3C38] mb-2"
              >
                4. Method
              </label>
              <select
                id="sb-method"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full px-3 py-2 border border-[#C9C5BA] bg-[#F4F3EE] font-mono text-xs text-[#141413]"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="DELETE">DELETE</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => runDispatch({ user, posture, target, method })}
            className="w-full py-3.5 px-5 bg-[#141413] text-[#F4F3EE] font-mono text-xs font-semibold uppercase tracking-[0.12em] hover:bg-[#1B7F5C] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{loading ? 'Executing Pipeline...' : 'Execute Live Request'}</span>
          </button>
        </div>

        {/* Live Output Console */}
        <div className="lg:col-span-8 border border-[#2A2D31] bg-[#0E0F10] text-[#F4F3EE] p-7 space-y-6">
          {!result ? (
            <div className="min-h-[420px] flex flex-col items-center justify-center text-center border border-dashed border-[#3A3D42] p-8">
              <Terminal className="w-8 h-8 text-[#C8C4BA] mb-4" />
              <div className="font-mono text-xs uppercase tracking-[0.14em] text-[#F4F3EE]">
                Live Sandbox Ready
              </div>
              <p className="font-sans text-xs text-[#C8C4BA] max-w-sm mt-2 mb-6 leading-relaxed">
                Click any scenario card above or run the first compliant admin flow below to
                inspect every stage live.
              </p>
              <button
                type="button"
                onClick={() => applyPreset(PRESETS[0])}
                className="px-5 py-2.5 bg-[#2AC78A] text-[#0E0F10] font-mono text-xs font-semibold uppercase tracking-wider hover:bg-[#F4F3EE] transition-colors"
              >
                Run Demo 1: Alice &rarr; Backend A
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#2A2D31]">
                <div className="flex items-center gap-3">
                  {result.decision === 'allow' ? (
                    <ShieldCheck className="w-6 h-6 text-[#2AC78A] shrink-0" />
                  ) : (
                    <ShieldAlert className="w-6 h-6 text-[#E63B2E] shrink-0" />
                  )}
                  <div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono text-lg font-semibold ${
                          result.decision === 'allow' ? 'text-[#2AC78A]' : 'text-[#FF6B5E]'
                        }`}
                      >
                        {result.statusText}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 border border-[#3A3D42] text-[#F4F3EE]">
                        {result.isLive ? 'LIVE DOCKER PROXY' : 'LOCAL SIM'}
                      </span>
                    </div>
                    {result.reason && (
                      <div className="font-mono text-xs text-[#E2DFD7] mt-1">{result.reason}</div>
                    )}
                  </div>
                </div>

                <div className="font-mono text-right tabular-nums">
                  <div className="text-[10px] uppercase tracking-wider text-[#C8C4BA]">
                    Total Trace
                  </div>
                  <div className="text-lg font-semibold text-[#F4F3EE]">
                    {result.total_ms.toFixed(2)} ms
                  </div>
                </div>
              </div>

              {/* 7-Step Clickable Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {result.steps.map((st) => {
                  const isSel = selectedStep === st.step;
                  const cls =
                    st.status === 'pass'
                      ? 'border-[#1B7F5C] bg-[#122E24] text-[#2AC78A]'
                      : st.status === 'fail'
                        ? 'border-[#E63B2E] bg-[#3B1614] text-[#FF6B5E]'
                        : 'border-[#2A2D31] bg-[#161719] text-[#A3A097]';
                  return (
                    <button
                      key={st.step}
                      type="button"
                      onClick={() => setSelectedStep(st.step)}
                      className={`p-2.5 border text-left transition-all ${cls} ${
                        isSel ? 'ring-1 ring-[#F4F3EE]' : 'opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] uppercase">
                        <span>0{st.step}</span>
                        <span>{st.status}</span>
                      </div>
                      <div className="font-mono text-[10px] text-[#F4F3EE] truncate mt-1">
                        {st.subsystem.replace('internal/', '')}
                      </div>
                    </button>
                  );
                })}
              </div>

              {inspectedStep && (
                <div className="border border-[#2A2D31] bg-[#161719] p-4 font-mono text-xs">
                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className="text-[#2AC78A] font-semibold">
                      STEP 0{inspectedStep.step}: {inspectedStep.name} ({inspectedStep.subsystem})
                    </span>
                    <span className="text-[#C8C4BA] tabular-nums">
                      {inspectedStep.latency_ms.toFixed(2)} ms
                    </span>
                  </div>
                  <p className="font-sans text-xs text-[#E2DFD7] leading-relaxed">
                    {inspectedStep.details}
                  </p>
                </div>
              )}

              {result.decision === 'allow' && (
                <div className="border border-[#1B7F5C]/60 bg-[#122E24]/60 p-3.5 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#2AC78A] font-semibold">
                    <Lock className="w-3.5 h-3.5" />
                    <span>
                      mTLS Verified: {result.mtlsInfo.tlsVersion} ({result.mtlsInfo.cipherSuite})
                    </span>
                  </div>
                  <span className="text-[#E2DFD7]">
                    {result.mtlsInfo.clientCert} &rarr; {result.mtlsInfo.serverCert}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-[#2A2D31] bg-[#161719] p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#C8C4BA]">
                      Equivalent cURL
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCurl}
                      className="inline-flex items-center gap-1 font-mono text-[10px] text-[#F4F3EE] hover:text-[#2AC78A]"
                    >
                      {copied ? (
                        <Check className="w-3 h-3 text-[#2AC78A]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copied ? 'COPIED' : 'COPY'}</span>
                    </button>
                  </div>
                  <pre className="font-mono text-[11px] text-[#E2DFD7] overflow-x-auto whitespace-pre-wrap leading-relaxed">
                    {result.curlCommand}
                  </pre>
                </div>

                <div className="border border-[#2A2D31] bg-[#161719] p-4">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#C8C4BA] mb-2">
                    Backend / Proxy Response
                  </div>
                  <pre className="font-mono text-[11px] text-[#2AC78A] overflow-x-auto whitespace-pre-wrap leading-relaxed">
                    {result.responseBody || '(empty body)'}
                  </pre>
                </div>
              </div>

              <div className="border border-[#2A2D31] bg-[#161719] px-4 py-3 flex flex-wrap items-center justify-between gap-3 font-mono text-[11px]">
                <span className="text-[#C8C4BA]">
                  Logged to <code className="text-[#F4F3EE]">audit-logs/audit.jsonl</code>
                </span>
                <button
                  type="button"
                  onClick={() => onSelectTab('audit')}
                  className="inline-flex items-center gap-1.5 text-[#2AC78A] hover:underline font-semibold"
                >
                  <span>Open 05 Audit Log</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
