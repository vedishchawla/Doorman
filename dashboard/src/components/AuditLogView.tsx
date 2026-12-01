import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { fetchAuditEntries, formatLocalTimestamp } from '../api';
import { AuditEntry } from '../types';

interface AuditLogViewProps {
  refreshSignal?: number;
}

export const AuditLogView: React.FC<AuditLogViewProps> = ({ refreshSignal = 0 }) => {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [isSample, setIsSample] = useState(true);
  const [decisionFilter, setDecisionFilter] = useState<string>('');
  const [userFilter, setUserFilter] = useState<string>('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAuditEntries({
        decision: decisionFilter || undefined,
        user: userFilter.trim() || undefined,
      });
      setEntries(res.entries.slice(0, 40));
      setIsSample(res.isSample);
    } finally {
      setLoading(false);
    }
  }, [decisionFilter, userFilter]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries, refreshSignal]);

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#C9C5BA]">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#3D3C38] mb-2">
            05 / ASYNC AUDIT LOG
          </div>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#141413]">
            Immutable Audit <em className="italic font-normal">Ledger.</em>
          </h1>
          <p className="font-sans text-sm text-[#3D3C38] mt-3 max-w-xl leading-relaxed">
            Every request dispatched from the Live Sandbox or terminal is recorded asynchronously to{' '}
            <code className="bg-[#EAE8E0] px-1">audit-logs/audit.jsonl</code> with step number and
            stage latencies.
          </p>
        </div>

        <div className="flex items-center gap-3 font-mono text-xs">
          <span
            className={`px-3 py-1.5 border text-[10px] uppercase tracking-wider font-semibold ${
              isSample
                ? 'border-[#D97706] text-[#B45309] bg-[#FEF3C7]'
                : 'border-[#1B7F5C] text-[#1B7F5C] bg-[#1B7F5C]/10'
            }`}
          >
            {isSample ? 'SAMPLE LOG' : 'LIVE AUDIT.JSONL'}
          </span>
          <button
            type="button"
            onClick={loadEntries}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-1.5 border border-[#141413] text-[#141413] hover:bg-[#EAE8E0] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>REFRESH</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex border border-[#C9C5BA] divide-x divide-[#C9C5BA] bg-[#EAE8E0] self-start">
          {[
            { id: '', label: 'ALL' },
            { id: 'allow', label: 'ALLOW' },
            { id: 'deny', label: 'DENY' },
          ].map((opt) => (
            <button
              key={opt.id || 'all'}
              type="button"
              onClick={() => setDecisionFilter(opt.id)}
              className={`px-4 py-2 font-mono text-xs transition-colors ${
                decisionFilter === opt.id
                  ? 'bg-[#141413] text-[#F4F3EE] font-semibold'
                  : 'text-[#3D3C38] hover:text-[#141413]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={userFilter}
          onChange={(e) => setUserFilter(e.target.value)}
          placeholder="Filter by user (e.g. alice, bob)..."
          className="w-full sm:w-72 px-4 py-2 border border-[#C9C5BA] bg-[#F4F3EE] font-mono text-xs text-[#141413] placeholder:text-[#6E6B62]"
        />
      </div>

      {/* Table */}
      <div className="border border-[#2A2D31] bg-[#0E0F10] text-[#F4F3EE] overflow-x-auto">
        <table className="w-full text-left border-collapse font-mono text-xs">
          <thead>
            <tr className="border-b border-[#2A2D31] bg-[#161719] text-[10px] uppercase tracking-[0.14em] text-[#C8C4BA]">
              <th className="py-3.5 px-4 w-8" />
              <th className="py-3.5 px-4">Timestamp</th>
              <th className="py-3.5 px-4">Identity</th>
              <th className="py-3.5 px-4">Request</th>
              <th className="py-3.5 px-4">Step</th>
              <th className="py-3.5 px-4">Decision</th>
              <th className="py-3.5 px-4">Policy / Reason</th>
              <th className="py-3.5 px-4 text-right">Auth / OPA / Up (ms)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2A2D31]">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-[#C8C4BA]">
                  No matching audit records found.
                </td>
              </tr>
            ) : (
              entries.map((entry, idx) => {
                const rowKey = `${entry.request_id}-${idx}`;
                const isOpen = expandedId === rowKey;
                const isAllow = entry.decision === 'allow';
                return (
                  <React.Fragment key={rowKey}>
                    <tr
                      onClick={() => setExpandedId(isOpen ? null : rowKey)}
                      className="hover:bg-[#161719] cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-4 text-[#C8C4BA]">
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-[#C8C4BA] whitespace-nowrap">
                        {formatLocalTimestamp(entry.timestamp)}
                      </td>
                      <td className="py-3.5 px-4 text-[#F4F3EE] whitespace-nowrap">
                        {entry.user || <span className="text-[#A3A097]">(anon)</span>}
                        {entry.geo && (
                          <span className="ml-2 text-[10px] text-[#C8C4BA]">[{entry.geo}]</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="text-[#C8C4BA] mr-2">{entry.method}</span>
                        <span className="text-[#F4F3EE]">{entry.resource}</span>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-[#E2DFD7]">STEP {entry.step}</td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 text-[10px] uppercase border ${
                            isAllow
                              ? 'border-[#1B7F5C] bg-[#122E24] text-[#2AC78A]'
                              : 'border-[#E63B2E] bg-[#3B1614] text-[#FF6B5E]'
                          }`}
                        >
                          {entry.decision}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[#E2DFD7] max-w-xs truncate">
                        {entry.policy_id ? (
                          <span>
                            <span className="text-[#FF6B5E] mr-1.5">{entry.policy_id}</span>
                            <span className="text-[#C8C4BA] font-sans">{entry.reason}</span>
                          </span>
                        ) : (
                          <span className="text-[#A3A097]">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums text-[#E2DFD7] whitespace-nowrap">
                        {entry.auth_ms.toFixed(2)} / {entry.opa_ms.toFixed(2)} /{' '}
                        {entry.upstream_ms.toFixed(2)}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-[#161719]">
                        <td colSpan={8} className="p-5 border-t border-[#2A2D31]">
                          <pre className="text-[11px] text-[#E2DFD7] overflow-x-auto leading-relaxed">
                            {JSON.stringify(entry, null, 2)}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
