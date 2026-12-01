import React, { useEffect, useState } from 'react';
import { fetchInfraStatus } from './api';
import { ViewTab } from './types';
import { TopNav } from './components/TopNav';
import { OverviewFlowView } from './components/OverviewFlowView';
import { LiveSandboxView } from './components/LiveSandboxView';
import { PolicyTesterView } from './components/PolicyTesterView';
import { BenchmarksView } from './components/BenchmarksView';
import { AuditLogView } from './components/AuditLogView';
import { CloudInfraView } from './components/CloudInfraView';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ViewTab>('overview');
  const [dockerRunning, setDockerRunning] = useState<boolean>(false);
  const [auditRefreshSignal, setAuditRefreshSignal] = useState<number>(0);

  useEffect(() => {
    fetchInfraStatus().then((status) => setDockerRunning(status.dockerRunning));
  }, []);

  const handleSelectTab = (tab: ViewTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F4F3EE] text-[#141413] flex flex-col">
      <TopNav
        activeTab={activeTab}
        dockerRunning={dockerRunning}
        onSelectTab={handleSelectTab}
      />

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-6 sm:px-10 lg:px-14 py-12 lg:py-16">
        {activeTab === 'overview' && <OverviewFlowView onSelectTab={handleSelectTab} />}
        {activeTab === 'sandbox' && (
          <LiveSandboxView
            onSelectTab={handleSelectTab}
            onRequestComplete={() => setAuditRefreshSignal((n) => n + 1)}
          />
        )}
        {activeTab === 'policy' && <PolicyTesterView />}
        {activeTab === 'benchmarks' && <BenchmarksView />}
        {activeTab === 'audit' && <AuditLogView refreshSignal={auditRefreshSignal} />}
        {activeTab === 'cloud' && <CloudInfraView />}
      </main>

      <footer className="bg-[#0E0F10] text-[#F4F3EE] border-t border-[#2A2D31] px-6 sm:px-10 lg:px-14 py-7 font-mono text-[11px]">
        <div className="max-w-[1320px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold tracking-[0.14em] uppercase text-[#F4F3EE]">
              Doorman
            </span>
            <span className="text-[#78756C]">/</span>
            <span className="text-[#C8C4BA]">
              Zero-Trust Identity-Aware Ingress Proxy · Go 1.22 · Keycloak · OPA · mTLS · Docker &amp; K8s
            </span>
          </div>
          <div className="text-[#C8C4BA]">FAIL-CLOSED AUTHZ · &lt; 12.00 MS P95 SLA</div>
        </div>
      </footer>
    </div>
  );
};
