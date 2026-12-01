import React from 'react';
import { ViewTab } from '../types';

export const NAV_TABS: { id: ViewTab; index: string; label: string }[] = [
  { id: 'overview', index: '01', label: 'Overview & Flow' },
  { id: 'sandbox', index: '02', label: 'Live Sandbox' },
  { id: 'policy', index: '03', label: 'Policy Tester' },
  { id: 'benchmarks', index: '04', label: 'Benchmarks' },
  { id: 'audit', index: '05', label: 'Audit Log' },
  { id: 'cloud', index: '06', label: 'Docker & K8s' },
];

interface TopNavProps {
  activeTab: ViewTab;
  dockerRunning: boolean;
  onSelectTab: (tab: ViewTab) => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  dockerRunning,
  onSelectTab,
}) => {
  return (
    <header className="sticky top-0 z-50 bg-[#F4F3EE] border-b border-[#C9C5BA] text-[#141413]">
      <div className="max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-14 h-16 flex items-center justify-between gap-6">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onSelectTab('overview')}
          className="flex items-center gap-3 text-left shrink-0"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center bg-[#141413] text-[#F4F3EE] font-mono text-xs font-semibold">
            DM
          </span>
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-[#141413]">
              Doorman
            </span>
            <span className="hidden xl:inline font-mono text-[11px] text-[#3D3C38] tracking-wider">
              ZT-INGRESS
            </span>
          </div>
        </button>

        {/* Multi-page navigation */}
        <nav aria-label="Primary pages" className="hidden md:flex items-center h-full gap-1">
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`relative h-full px-3 lg:px-4 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.06em] transition-colors whitespace-nowrap ${
                  isActive
                    ? 'text-[#141413] font-semibold'
                    : 'text-[#4A4944] hover:text-[#141413]'
                }`}
              >
                <span className="tabular-nums opacity-60">{tab.index}</span>
                <span>{tab.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#141413]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Telemetry + Stack Status */}
        <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums shrink-0">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 border border-[#C9C5BA] bg-[#EAE8E0]">
            <span className="text-[#3D3C38]">p95</span>
            <span className="font-semibold text-[#1B7F5C]">7.34 ms</span>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('cloud')}
            className="flex items-center gap-2 px-3 py-1.5 border border-[#C9C5BA] hover:border-[#141413] transition-colors"
            title={dockerRunning ? 'Docker Compose stack active' : 'Standalone mode'}
          >
            <span className="relative flex h-2 w-2">
              {dockerRunning && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#1B7F5C] opacity-75" />
              )}
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  dockerRunning ? 'bg-[#1B7F5C]' : 'bg-[#D97706]'
                }`}
              />
            </span>
            <span className="uppercase tracking-wider text-[#141413] font-medium">
              {dockerRunning ? 'STACK LIVE' : 'STANDBY'}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile horizontal tab strip */}
      <div className="md:hidden border-t border-[#C9C5BA] px-4 py-2 flex gap-2 overflow-x-auto bg-[#EAE8E0]">
        {NAV_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`px-3 py-1.5 font-mono text-[11px] uppercase whitespace-nowrap border ${
                isActive
                  ? 'bg-[#141413] text-[#F4F3EE] border-[#141413] font-semibold'
                  : 'bg-[#F4F3EE] text-[#3D3C38] border-[#C9C5BA]'
              }`}
            >
              {tab.index} {tab.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
