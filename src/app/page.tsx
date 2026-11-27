"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sidebar, NavTab } from "@/components/Sidebar";
import { DashboardView } from "@/components/DashboardView";
import { ClientsView } from "@/components/ClientsView";
import { ClientDetailDrawer } from "@/components/ClientDetailDrawer";
import { ManualPaymentModal } from "@/components/ManualPaymentModal";
import { CreateLicenseModal } from "@/components/CreateLicenseModal";
import { LicenseManagerView } from "@/components/LicenseManagerView";
import { ApplicationsView } from "@/components/ApplicationsView";
import { DeviceManagerView } from "@/components/DeviceManagerView";
import { TelemetryView } from "@/components/TelemetryView";
import { SimulatorView } from "@/components/SimulatorView";
import { SdkDocsView } from "@/components/SdkDocsView";
import { MasterLoginView } from "@/components/MasterLoginView";
import { Spotlight } from "@/components/ui/Spotlight";
import { formatFingerprintPreview } from "@/lib/security/client-fingerprint";
import { Database, Laptop, LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
  License,
  ActivatedDevice,
  LicenseLog,
  Company,
  CompanyWithStats,
  Application,
} from "@/lib/types";
import {
  initialLicenses,
  initialDevices,
  initialLogs,
  initialCompanies,
  initialApps,
  store,
} from "@/lib/store";

export default function Home() {
  const [currentTab, setCurrentTab] = useState<NavTab>("dashboard");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpenCreateModal, setIsOpenCreateModal] = useState(false);

  // Core application data state
  const [licenses, setLicenses] = useState<License[]>(initialLicenses);
  const [devices, setDevices] = useState<ActivatedDevice[]>(initialDevices);
  const [logs, setLogs] = useState<LicenseLog[]>(initialLogs);
  const [companies, setCompanies] = useState<Company[]>(initialCompanies);
  const [clients, setClients] = useState<CompanyWithStats[]>(
    store.getCompaniesWithStats()
  );
  const [apps, setApps] = useState<Application[]>(initialApps);

  // Manual payment modal state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentCompanyId, setPaymentCompanyId] = useState<string | undefined>(undefined);
  const [paymentLicenseId, setPaymentLicenseId] = useState<string | undefined>(undefined);

  // Super Admin Master Session State
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [activeFingerprint, setActiveFingerprint] = useState<string>("");

  // Database / Supabase Connection Status
  const [dbStatus, setDbStatus] = useState<{
    connected: boolean;
    provider?: string;
    latency_ms?: number;
    error?: string;
    isChecking: boolean;
  }>({ connected: false, isChecking: true });

  const checkDbConnection = useCallback(async (manual = false) => {
    try {
      setDbStatus((prev) => ({ ...prev, isChecking: true }));
      const res = await fetch("/health", { cache: "no-store" });
      const data = await res.json();
      const connected = Boolean(data.database?.connected);
      const latency = data.database?.latency_ms;
      const errorMsg = data.database?.error;

      setDbStatus({
        connected,
        provider: data.database?.provider || "supabase",
        latency_ms: latency,
        error: errorMsg,
        isChecking: false,
      });

      if (manual) {
        if (connected) {
          toast.success("¡Supabase está Activo y Conectado!", {
            description: `Latencia: ${latency}ms. Todas las licencias y clientes se sincronizan en la nube.`,
          });
        } else {
          toast.warning("Supabase no responde aún", {
            description: "El proyecto en Supabase sigue pausado o desconectado. Si pulsaste 'Restore project', espera 1 o 2 minutos y vuelve a pulsar este botón.",
            duration: 8000,
          });
        }
      }
    } catch {
      setDbStatus({ connected: false, isChecking: false });
      if (manual) {
        toast.error("No se pudo contactar el endpoint de verificación de base de datos.");
      }
    }
  }, []);

  useEffect(() => {
    checkDbConnection();
  }, [checkDbConnection]);

  // Verificar sesión maestra al montar la aplicación
  useEffect(() => {
    async function checkMasterSession() {
      try {
        const res = await fetch("/api/v1/auth/master-session");
        const data = await res.json();
        if (data.authenticated) {
          setIsAuthenticated(true);
          setActiveFingerprint(data.device_fingerprint || "");
        } else {
          setIsAuthenticated(false);
        }
      } catch {
        setIsAuthenticated(false);
      }
    }
    checkMasterSession();
  }, []);

  const handleMasterLogout = async () => {
    try {
      await fetch("/api/v1/auth/master-logout", { method: "POST" });
      setIsAuthenticated(false);
      toast.info("Sesión Maestra cerrada exitosamente.");
    } catch {
      setIsAuthenticated(false);
    }
  };

  // Client detail drawer state
  const [selectedClientForDetail, setSelectedClientForDetail] = useState<CompanyWithStats | null>(null);
  const [isClientDetailOpen, setIsClientDetailOpen] = useState(false);

  // Preselected company and app for new license
  const [licensePreselectedCompany, setLicensePreselectedCompany] = useState<string | undefined>(undefined);
  const [licensePreselectedApp, setLicensePreselectedApp] = useState<string | undefined>(undefined);

  // Fetch / Sync with API
  const refreshData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [licRes, statsRes, clientsRes, appsRes] = await Promise.all([
        fetch("/api/v1/licenses"),
        fetch("/api/v1/stats"),
        fetch("/api/v1/clients"),
        fetch("/api/v1/apps"),
      ]);

      if (licRes.ok) {
        const licData = await licRes.json();
        if (licData.licenses) setLicenses(licData.licenses);
        if (licData.companies) setCompanies(licData.companies);
        if (licData.apps) setApps(licData.apps);
        if (licData.devices) setDevices(licData.devices);
      }

      if (statsRes.ok) {
        const statsData = await statsRes.json();
        if (statsData.recent_logs) setLogs(statsData.recent_logs);
      }

      if (clientsRes.ok) {
        const clientsData = await clientsRes.json();
        if (clientsData.clients) {
          setClients(clientsData.clients);
          // If detailed client is open, keep it updated without re-triggering refreshData
          setSelectedClientForDetail((prev) => {
            if (!prev) return null;
            return (
              clientsData.clients.find(
                (c: CompanyWithStats) => c.id === prev.id
              ) || prev
            );
          });
        }
      }

      if (appsRes.ok) {
        const appsData = await appsRes.json();
        if (appsData.apps) {
          setApps(appsData.apps);
        }
      }
    } catch (err) {
      console.error("Error refreshing data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Actions
  const handleExtendLicense = async (id: string, days: number) => {
    try {
      const res = await fetch("/api/v1/licenses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "extend", days }),
      });
      if (res.ok) {
        await refreshData();
      } else {
        const err = await res.json();
        alert("Error al extender la vigencia: " + err.error);
      }
    } catch (e: any) {
      alert("Error: " + e.message);
    }
  };

  const handleUpdateStatus = async (id: string, status: License["status"]) => {
    try {
      const res = await fetch("/api/v1/licenses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (res.ok) {
        await refreshData();
      } else {
        const err = await res.json();
        alert("Error al actualizar estado: " + err.error);
      }
    } catch (e: any) {
      alert("Error: " + e.message);
    }
  };

  const handleCreateLicense = async (data: {
    company_id: string;
    app_id: string;
    plan_tier: "Standard" | "Professional" | "Enterprise";
    max_seats: number;
    duration_days: number;
    notes?: string;
    customer_email?: string;
  }) => {
    const res = await fetch("/api/v1/licenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      await refreshData();
      return json;
    } else {
      const errMsg = json.error || json.message || "No se pudo registrar la licencia en Supabase";
      throw new Error(errMsg);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    const res = await fetch("/api/v1/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke", device_id: deviceId }),
    });
    if (res.ok) {
      await refreshData();
    } else {
      const json = await res.json();
      throw new Error(json.error || "No se pudo desvincular el dispositivo");
    }
  };

  const handleOpenManualPayment = (companyId?: string, licenseId?: string) => {
    setPaymentCompanyId(companyId);
    setPaymentLicenseId(licenseId);
    setIsPaymentModalOpen(true);
  };

  const handleSelectClientForDetail = (client: CompanyWithStats) => {
    setSelectedClientForDetail(client);
    setIsClientDetailOpen(true);
  };

  const handleOpenCreateLicenseForClient = (companyId: string) => {
    setLicensePreselectedCompany(companyId);
    setIsOpenCreateModal(true);
    setIsClientDetailOpen(false);
  };

  const tenMinAgo = Date.now() - 10 * 60 * 1000;
  const liveDevicesCount = devices.filter(
    (d) => d.is_active && new Date(d.last_heartbeat_at).getTime() > tenMinAgo
  ).length;

  const fraudAlertCount = logs.filter(
    (l) => l.event_type === "activate_fraud_blocked"
  ).length;

  // Estado 1: Verificando sesión maestra
  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen bg-[#09090b] text-white flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 animate-pulse">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-violet-600 to-emerald-400 flex items-center justify-center shadow-lg shadow-violet-500/25">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <span className="text-xs text-zinc-400 font-medium">
            Verificando autorización de terminal maestra...
          </span>
        </div>
      </div>
    );
  }

  // Estado 2: No autenticado -> Pantalla de Login Super Admin con Device Binding
  if (isAuthenticated === false) {
    return (
      <MasterLoginView
        onSuccess={(fp) => {
          setIsAuthenticated(true);
          setActiveFingerprint(fp);
          refreshData();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex relative overflow-x-hidden">
      {/* Subtle Background Grid Mesh with Radial Mask */}
      <div className="fixed inset-0 pointer-events-none bg-grid-pattern mask-radial z-0 opacity-60" />

      {/* Directional Spotlights (Aceternity UI effect) */}
      <Spotlight className="-top-40 left-0 md:left-64 md:-top-20" fill="#8b5cf6" />
      <Spotlight className="top-1/3 right-0" fill="#10b981" />

      {/* Background radial ambient lights */}
      <div className="fixed top-0 left-1/4 w-[500px] h-[500px] bg-violet-600/10 rounded-full blur-[140px] pointer-events-none" />
      <div className="fixed bottom-10 right-1/4 w-[450px] h-[450px] bg-emerald-500/10 rounded-full blur-[140px] pointer-events-none" />

      {/* Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onTabChange={(tab) => setCurrentTab(tab)}
        isCollapsed={isCollapsed}
        onToggleCollapse={() => setIsCollapsed(!isCollapsed)}
        fraudAlertCount={fraudAlertCount}
        liveDevicesCount={liveDevicesCount}
        clientsCount={clients.length}
        appsCount={apps.length}
      />

      {/* Main Content Area */}
      <main
        className={`flex-1 min-h-screen transition-all duration-300 px-4 md:px-8 py-8 relative z-10 ${
          isCollapsed ? "md:pl-28" : "md:pl-[304px]"
        }`}
      >
        <div className="max-w-7xl mx-auto">
          {/* Top Bar: Estación Maestra & Cerrar Sesión Maestra */}
          <div className="mb-6 pb-4 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium shadow-sm">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <Laptop className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  Estación Maestra:{" "}
                  <span className="font-mono font-semibold text-white">
                    {formatFingerprintPreview(activeFingerprint)}
                  </span>
                </span>
              </div>

              {/* Botón de Estado y Diagnóstico de Supabase en Tiempo Real */}
              <button
                onClick={() => checkDbConnection(true)}
                disabled={dbStatus.isChecking}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium border transition-all active:scale-95 ${
                  dbStatus.connected
                    ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300 hover:bg-emerald-500/20"
                    : "bg-amber-500/15 border-amber-500/30 text-amber-300 hover:bg-amber-500/25 animate-pulse"
                }`}
                title="Haz clic para probar la conexión con Supabase en tiempo real"
              >
                <span className="relative flex h-2 w-2">
                  {dbStatus.connected ? (
                    <>
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                    </>
                  ) : (
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-400" />
                  )}
                </span>
                <Database className={`w-3.5 h-3.5 ${dbStatus.connected ? "text-emerald-400" : "text-amber-400"}`} />
                <span>
                  {dbStatus.isChecking ? (
                    <span className="flex items-center gap-1.5">
                      <RefreshCw className="w-3 h-3 animate-spin" /> Probando...
                    </span>
                  ) : dbStatus.connected ? (
                    `Supabase: En Línea (${dbStatus.latency_ms || 0}ms)`
                  ) : (
                    "Supabase: Desconectado / Pausado (Probar)"
                  )}
                </span>
              </button>
            </div>

            <button
              onClick={handleMasterLogout}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-semibold shadow-lg shadow-rose-950/30 transition-all active:scale-95 shrink-0"
              title="Cerrar Sesión Maestra"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" />
              <span>Cerrar Sesión Maestra</span>
            </button>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={currentTab}
              initial={{ opacity: 0, y: 14, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -10, filter: "blur(4px)" }}
              transition={{ type: "spring", stiffness: 350, damping: 28 }}
            >
              {currentTab === "dashboard" && (
                <DashboardView
                  licenses={licenses}
                  devices={devices}
                  logs={logs}
                  apps={apps}
                  onNavigateTab={(tab) => setCurrentTab(tab)}
                  onOpenCreateLicense={() => setIsOpenCreateModal(true)}
                  onRefreshData={refreshData}
                  isLoading={isLoading}
                />
              )}

              {currentTab === "apps" && (
                <ApplicationsView
                  apps={apps}
                  licenses={licenses}
                  onRefresh={refreshData}
                  onOpenCreateLicenseForApp={(appId) => {
                    setLicensePreselectedApp(appId);
                    setCurrentTab("licenses");
                    setIsOpenCreateModal(true);
                  }}
                />
              )}

              {currentTab === "clients" && (
                <ClientsView
                  clients={clients}
                  onRefresh={refreshData}
                  onSelectClientForDetail={handleSelectClientForDetail}
                  onOpenManualPayment={handleOpenManualPayment}
                  onOpenCreateLicense={(companyId) => {
                    setLicensePreselectedCompany(companyId);
                    setIsOpenCreateModal(true);
                  }}
                />
              )}

              {currentTab === "licenses" && (
                <LicenseManagerView
                  licenses={licenses}
                  companies={companies}
                  apps={apps}
                  onRefresh={refreshData}
                  isOpenCreateModal={isOpenCreateModal}
                  onSetOpenCreateModal={(open) => {
                    setIsOpenCreateModal(open);
                    if (!open) {
                      setLicensePreselectedApp(undefined);
                    }
                  }}
                  onExtendLicense={handleExtendLicense}
                  onUpdateStatus={handleUpdateStatus}
                  onCreateLicense={handleCreateLicense}
                  onOpenManualPayment={handleOpenManualPayment}
                  preselectedAppId={licensePreselectedApp}
                />
              )}

              {currentTab === "devices" && (
                <DeviceManagerView
                  devices={devices}
                  licenses={licenses}
                  onRevokeDevice={handleRevokeDevice}
                  onRefresh={refreshData}
                />
              )}

              {currentTab === "telemetry" && (
                <TelemetryView
                  logs={logs}
                  onRefresh={refreshData}
                  isLoading={isLoading}
                />
              )}

              {currentTab === "simulator" && (
                <SimulatorView
                  licenses={licenses}
                  apps={apps}
                  onTriggerRefresh={refreshData}
                />
              )}

              {currentTab === "sdk" && <SdkDocsView />}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Create License Modal (Global across all views: Dashboard, Apps, Clients, Licenses) */}
      <CreateLicenseModal
        isOpen={isOpenCreateModal}
        onClose={() => {
          setIsOpenCreateModal(false);
          setLicensePreselectedCompany(undefined);
          setLicensePreselectedApp(undefined);
        }}
        companies={companies}
        apps={apps}
        preselectedCompanyId={licensePreselectedCompany}
        preselectedAppId={licensePreselectedApp}
        onCreateLicense={handleCreateLicense}
      />

      {/* Manual Payment Modal */}
      <ManualPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setPaymentCompanyId(undefined);
          setPaymentLicenseId(undefined);
        }}
        companies={companies}
        licenses={licenses}
        preselectedCompanyId={paymentCompanyId}
        preselectedLicenseId={paymentLicenseId}
        onPaymentSuccess={refreshData}
      />

      {/* Client Detail Drawer */}
      <ClientDetailDrawer
        client={selectedClientForDetail}
        isOpen={isClientDetailOpen}
        onClose={() => {
          setIsClientDetailOpen(false);
          setSelectedClientForDetail(null);
        }}
        onOpenCreateLicenseForClient={handleOpenCreateLicenseForClient}
        onOpenManualPaymentForClient={(comp, lic) => {
          handleOpenManualPayment(comp, lic);
        }}
      />
    </div>
  );
}
