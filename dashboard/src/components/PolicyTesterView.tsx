import React, { useEffect, useState } from 'react';
import { Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { evaluatePolicy, fetchRegoSource } from '../api';
import { PolicyEvaluationResult, PolicyInput } from '../types';

interface PolicyPreset {
  id: string;
  name: string;
  expected: 'allow' | 'deny';
  input: PolicyInput;
}

const PRESETS: PolicyPreset[] = [
  {
    id: 'admin-allow',
    name: 'Admin standard grant (all paths, all methods)',
    expected: 'allow',
    input: {
      user: 'alice',
      roles: ['admin', 'default-roles-zt'],
      resource: '/backend-a/data',
      method: 'GET',
      ip: '172.18.0.7',
      geo: 'IN',
      time: '14:00',
      device_posture: {
        device_id: 'sec-ops-mac-01',
        disk_encrypted: true,
        firewall_on: true,
        os_patch_age_days: 5,
      },
    },
  },
  {
    id: 'viewer-allow',
    name: 'Viewer standard grant (business hours, GET, non-admin)',
    expected: 'allow',
    input: {
      user: 'bob',
      roles: ['viewer', 'default-roles-zt'],
      resource: '/backend-b/reports',
      method: 'GET',
      ip: '172.18.0.7',
      geo: 'IN',
      time: '11:00',
      device_posture: {
        device_id: 'sec-ops-mac-02',
        disk_encrypted: true,
        firewall_on: true,
        os_patch_age_days: 12,
      },
    },
  },
  {
    id: 'viewer-admin-deny',
    name: 'Viewer denied: /admin path prohibited',
    expected: 'deny',
    input: {
      user: 'bob',
      roles: ['viewer', 'default-roles-zt'],
      resource: '/admin/config',
      method: 'GET',
      ip: '172.18.0.7',
      geo: 'IN',
      time: '14:00',
      device_posture: {
        device_id: 'sec-ops-mac-02',
        disk_encrypted: true,
        firewall_on: true,
        os_patch_age_days: 12,
      },
    },
  },
  {
    id: 'viewer-hours-deny',
    name: 'Viewer denied: outside business hours (21:00)',
    expected: 'deny',
    input: {
      user: 'bob',
      roles: ['viewer', 'default-roles-zt'],
      resource: '/backend-a/data',
      method: 'GET',
      ip: '172.18.0.7',
      geo: 'IN',
      time: '21:00',
      device_posture: {
        device_id: 'sec-ops-mac-02',
        disk_encrypted: true,
        firewall_on: true,
        os_patch_age_days: 12,
      },
    },
  },
  {
    id: 'viewer-post-deny',
    name: 'Viewer denied: mutating method (POST)',
    expected: 'deny',
    input: {
      user: 'bob',
      roles: ['viewer', 'default-roles-zt'],
      resource: '/backend-a/data',
      method: 'POST',
      ip: '172.18.0.7',
      geo: 'IN',
      time: '14:00',
      device_posture: {
        device_id: 'sec-ops-mac-02',
        disk_encrypted: true,
        firewall_on: true,
        os_patch_age_days: 12,
      },
    },
  },
  {
    id: 'geo-blocked-deny',
    name: 'Geo-blocking denied: country not in allowlist (RU)',
    expected: 'deny',
    input: {
      user: 'alice',
      roles: ['admin'],
      resource: '/backend-a/data',
      method: 'GET',
      ip: '198.51.100.22',
      geo: 'RU',
      time: '14:00',
      device_posture: {
        device_id: 'sec-ops-mac-01',
        disk_encrypted: true,
        firewall_on: true,
        os_patch_age_days: 5,
      },
    },
  },
  {
    id: 'posture-disk-deny',
    name: 'Device posture denied: disk not encrypted',
    expected: 'deny',
    input: {
      user: 'alice',
      roles: ['admin'],
      resource: '/backend-a/data',
      method: 'GET',
      ip: '172.18.0.7',
      geo: 'IN',
      time: '14:00',
      device_posture: {
        device_id: 'untrusted-host',
        disk_encrypted: false,
        firewall_on: true,
        os_patch_age_days: 5,
      },
    },
  },
  {
    id: 'posture-firewall-deny',
    name: 'Device posture denied: firewall disabled',
    expected: 'deny',
    input: {
      user: 'alice',
      roles: ['admin'],
      resource: '/backend-a/data',
      method: 'GET',
      ip: '172.18.0.7',
      geo: 'IN',
      time: '14:00',
      device_posture: {
        device_id: 'untrusted-host',
        disk_encrypted: true,
        firewall_on: false,
        os_patch_age_days: 5,
      },
    },
  },
  {
    id: 'posture-patch-deny',
    name: 'Device posture denied: OS patch age exceeds 30 days (45 days)',
    expected: 'deny',
    input: {
      user: 'alice',
      roles: ['admin'],
      resource: '/backend-a/data',
      method: 'GET',
      ip: '172.18.0.7',
      geo: 'IN',
      time: '14:00',
      device_posture: {
        device_id: 'stale-laptop',
        disk_encrypted: true,
        firewall_on: true,
        os_patch_age_days: 45,
      },
    },
  },
  {
    id: 'unknown-role-deny',
    name: 'Unknown role denied: user lacks admin or viewer',
    expected: 'deny',
    input: {
      user: 'contractor',
      roles: ['contractor-read'],
      resource: '/backend-a/data',
      method: 'GET',
      ip: '172.18.0.7',
      geo: 'IN',
      time: '14:00',
      device_posture: {
        device_id: 'sec-ops-mac-01',
        disk_encrypted: true,
        firewall_on: true,
        os_patch_age_days: 5,
      },
    },
  },
];

export const PolicyTesterView: React.FC = () => {
  const [selectedPreset, setSelectedPreset] = useState<string>(PRESETS[0].id);
  const [jsonInput, setJsonInput] = useState<string>(JSON.stringify(PRESETS[0].input, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [result, setResult] = useState<PolicyEvaluationResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [regoSource, setRegoSource] = useState<string>('');
  const [showRego, setShowRego] = useState<boolean>(false);

  useEffect(() => {
    fetchRegoSource().then(setRegoSource);
  }, []);

  const runEvaluation = async (rawText: string) => {
    try {
      const parsed = JSON.parse(rawText) as PolicyInput;
      setJsonError(null);
      setIsEvaluating(true);
      const res = await evaluatePolicy(parsed);
      setResult(res);
    } catch (e: any) {
      setJsonError(e?.message || 'Invalid JSON syntax');
    } finally {
      setIsEvaluating(false);
    }
  };

  const handlePresetChange = (presetId: string) => {
    setSelectedPreset(presetId);
    const p = PRESETS.find((x) => x.id === presetId);
    if (p) {
      const text = JSON.stringify(p.input, null, 2);
      setJsonInput(text);
      setJsonError(null);
      runEvaluation(text);
    }
  };

  const handleJsonChange = (val: string) => {
    setJsonInput(val);
    try {
      JSON.parse(val);
      setJsonError(null);
    } catch (e: any) {
      setJsonError(e?.message || 'Invalid JSON');
    }
  };

  const activeRuleIds = new Set((result?.denials || []).map((d) => d.rule_id));
  const regoLines = regoSource.split('\n');

  return (
    <div className="space-y-10">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#C9C5BA]">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#3D3C38] mb-2">
            03 / OPA POLICY EVALUATION TESTER
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#141413]">
            JSON Policy <em className="italic font-normal">Tester.</em>
          </h1>
          <p className="font-sans text-sm text-[#3D3C38] mt-3 max-w-xl leading-relaxed">
            Pick a preset fixture or edit the raw JSON input document directly, then click{' '}
            <strong className="text-[#141413]">Evaluate Policy</strong> to inspect deterministic
            denials against <code className="bg-[#EAE8E0] px-1">zt.authz</code>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowRego((v) => !v)}
          className="px-4 py-2.5 border border-[#141413] font-mono text-xs uppercase tracking-wider text-[#141413] hover:bg-[#EAE8E0] transition-colors self-start lg:self-auto"
        >
          {showRego ? 'Hide policies/authz.rego' : 'View policies/authz.rego'}
        </button>
      </div>

      {/* Fixture Selector Strip */}
      <div className="border border-[#C9C5BA] bg-[#EAE8E0] p-6">
        <label
          htmlFor="policy-preset-select"
          className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#3D3C38] mb-3"
        >
          Select Test Fixture / Preset Scenario
        </label>
        <div className="flex flex-col sm:flex-row gap-4">
          <select
            id="policy-preset-select"
            value={selectedPreset}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="flex-1 px-4 py-3 border border-[#C9C5BA] bg-[#F4F3EE] font-mono text-xs text-[#141413]"
          >
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.expected.toUpperCase()}] {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={isEvaluating || Boolean(jsonError)}
            onClick={() => runEvaluation(jsonInput)}
            className="px-6 py-3 bg-[#141413] text-[#F4F3EE] font-mono text-xs font-semibold uppercase tracking-[0.12em] hover:bg-[#1B7F5C] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isEvaluating ? 'Evaluating...' : 'Evaluate Policy'}</span>
          </button>
        </div>
      </div>

      {/* Clean 2-Column JSON Input + Evaluation Result */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left: Input JSON Editor */}
        <div className="border border-[#2A2D31] bg-[#0E0F10] text-[#F4F3EE] flex flex-col">
          <div className="px-5 py-3.5 border-b border-[#2A2D31] bg-[#161719] flex items-center justify-between font-mono text-xs">
            <span className="font-semibold text-[#F4F3EE]">INPUT JSON DOCUMENT (input)</span>
            <span
              className={`text-[11px] font-semibold ${
                jsonError ? 'text-[#FF6B5E]' : 'text-[#2AC78A]'
              }`}
            >
              {jsonError ? 'INVALID JSON' : 'VALID JSON'}
            </span>
          </div>

          <textarea
            aria-label="Policy input JSON"
            value={jsonInput}
            onChange={(e) => handleJsonChange(e.target.value)}
            spellCheck={false}
            rows={18}
            className="w-full flex-1 p-5 bg-[#0E0F10] text-[#F4F3EE] font-mono text-xs leading-relaxed focus:outline-none resize-y"
          />

          {jsonError && (
            <div className="px-5 py-3 border-t border-[#E63B2E] bg-[#3B1614] font-mono text-xs text-[#FF6B5E]">
              {jsonError}
            </div>
          )}
        </div>

        {/* Right: Evaluation Output */}
        <div className="border border-[#2A2D31] bg-[#0E0F10] text-[#F4F3EE] flex flex-col">
          <div className="px-5 py-3.5 border-b border-[#2A2D31] bg-[#161719] flex items-center justify-between font-mono text-xs">
            <span className="font-semibold text-[#F4F3EE]">EVALUATION RESULT</span>
            <span className="text-[11px] text-[#C8C4BA]">ENGINE: zt.authz / REST</span>
          </div>

          <div className="p-6 flex-1 flex flex-col justify-between gap-6">
            {!result ? (
              <div className="flex-1 min-h-[300px] flex items-center justify-center text-center font-mono text-xs text-[#C8C4BA]">
                Click <span className="text-[#F4F3EE] mx-1.5 font-semibold">Evaluate Policy</span>{' '}
                to inspect output.
              </div>
            ) : (
              <div className="space-y-6">
                {/* Decision Banner */}
                <div
                  className={`p-5 border ${
                    result.allow
                      ? 'border-[#1B7F5C] bg-[#122E24]'
                      : 'border-[#E63B2E] bg-[#3B1614]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      {result.allow ? (
                        <ShieldCheck className="w-6 h-6 text-[#2AC78A] shrink-0" />
                      ) : (
                        <ShieldAlert className="w-6 h-6 text-[#FF6B5E] shrink-0" />
                      )}
                      <div>
                        <div className="font-mono text-[10px] uppercase tracking-wider text-[#E2DFD7]">
                          Verdict
                        </div>
                        <div
                          className={`font-mono text-xl font-semibold ${
                            result.allow ? 'text-[#2AC78A]' : 'text-[#FF6B5E]'
                          }`}
                        >
                          {result.allow
                            ? 'ALLOW — REQUEST PERMITTED'
                            : `DENY — ${result.policy_id || 'denied'}`}
                        </div>
                      </div>
                    </div>
                  </div>
                  {result.reason && (
                    <div className="mt-3 pt-3 border-t border-[#E63B2E]/40 font-mono text-xs text-[#F4F3EE]">
                      {result.reason}
                    </div>
                  )}
                </div>

                {/* Deterministic Denials */}
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#C8C4BA] mb-2.5">
                    Triggered Rules ({(result.denials || []).length})
                  </div>
                  {!result.denials || result.denials.length === 0 ? (
                    <div className="p-4 border border-[#2A2D31] bg-[#161719] font-mono text-xs text-[#2AC78A]">
                      0 denials — explicit role grant satisfied.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#2A2D31] border border-[#2A2D31] bg-[#161719]">
                      {result.denials.map((d) => (
                        <div key={d.rule_id} className="p-3.5 font-mono text-xs space-y-1">
                          <div className="text-[#FF6B5E] font-semibold">[{d.rule_id}]</div>
                          <div className="font-sans text-[#E2DFD7]">{d.message}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Raw OPA JSON */}
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#C8C4BA] mb-2">
                    Raw OPA Response JSON
                  </div>
                  <pre className="p-4 border border-[#2A2D31] bg-[#161719] font-mono text-[11px] text-[#E2DFD7] overflow-x-auto leading-relaxed">
                    {JSON.stringify({ result }, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Optional Rego Source Drawer */}
      {showRego && (
        <div className="border border-[#2A2D31] bg-[#0E0F10] text-[#F4F3EE]">
          <div className="px-5 py-3 border-b border-[#2A2D31] bg-[#161719] flex items-center justify-between font-mono text-xs">
            <span className="font-semibold">policies/authz.rego</span>
            <span className="text-[#C8C4BA]">HIGHLIGHTING MATCHED RULES</span>
          </div>
          <div className="p-5 overflow-auto max-h-[380px] font-mono text-[11px] leading-relaxed">
            {regoLines.map((line, idx) => {
              let matched = false;
              for (const id of activeRuleIds) {
                if (line.includes(`"${id}"`)) matched = true;
              }
              return (
                <div
                  key={idx}
                  className={`flex gap-4 py-0.5 ${
                    matched
                      ? 'bg-[#3B1614] text-[#FF6B5E] border-l-2 border-[#E63B2E] pl-2 font-semibold'
                      : 'text-[#E2DFD7] pl-2.5'
                  }`}
                >
                  <span className="w-6 text-right text-[#78756C] select-none tabular-nums shrink-0">
                    {idx + 1}
                  </span>
                  <span className="whitespace-pre">{line}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
