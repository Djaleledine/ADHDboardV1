"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  CreditCard,
  FolderPlus,
  LayoutGrid,
  LogOut,
  Play,
  Plus,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from "lucide-react";
import { BootProgressOverlay, type BootStage } from "@/components/BootProgressOverlay";
import { PairMobileModal } from "@/components/companion/PairMobileModal";
import { SandboxImportBanner } from "@/components/dashboard/SandboxImportBanner";
import { ThemeToggle } from "@/components/ThemeToggle";

interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  plan: string;
  role: string;
}

interface WorkspaceSummary {
  id: string;
  orgId: string;
  name: string;
  slug: string;
  defaultCompanyTab: string;
}

interface BoardSummary {
  id: string;
  orgId: string;
  workspaceId: string;
  roomId: string;
  title: string;
  companyTab: string;
  visibility: string;
  role: string;
  updatedAt: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const [orgs, setOrgs] = useState<OrgSummary[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>("");
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [bootStage, setBootStage] = useState<BootStage>("storage");
  const [bootProgress, setBootProgress] = useState(20);
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCompanyTab, setNewCompanyTab] = useState("engineering");
  const [newVisibility, setNewVisibility] = useState("workspace");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [pairOpen, setPairOpen] = useState(false);

  const loadBoardsAndWorkspaces = useCallback(async (orgId?: string) => {
    setLoading(true);
    setBootStage("storage");
    setBootProgress(25);
    setServiceUnavailable(false);
    setError(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8_000);

    try {
      const orgRes = await fetch("/api/orgs", { signal: controller.signal });
      if (orgRes.status === 401) {
        setBootStage("ready");
        setBootProgress(100);
        router.push("/login?redirectTo=%2Fdashboard");
        return;
      }
      if (orgRes.status === 503) {
        setServiceUnavailable(true);
        setBootStage("ready");
        setBootProgress(100);
        return;
      }
      if (!orgRes.ok) {
        setError("Could not load organizations.");
        setBootStage("ready");
        setBootProgress(100);
        return;
      }
      setBootStage("sync");
      setBootProgress(55);
      const orgData = (await orgRes.json()) as { organizations?: OrgSummary[] };
      const orgList = orgData.organizations ?? [];
      setOrgs(orgList);
      const activeOrgId = orgId || orgList[0]?.id || "";
      setSelectedOrgId(activeOrgId);

      const wsRes = await fetch(
        activeOrgId ? `/api/workspaces?orgId=${encodeURIComponent(activeOrgId)}` : "/api/workspaces",
        { signal: controller.signal }
      );
      const wsData = wsRes.ok
        ? ((await wsRes.json()) as { workspaces?: WorkspaceSummary[] })
        : { workspaces: [] };
      const wsList = wsData.workspaces ?? [];
      setWorkspaces(wsList);
      const activeWsId = wsList[0]?.id ?? "";
      setSelectedWorkspaceId(activeWsId);

      setBootProgress(82);
      const boardsRes = await fetch("/api/boards", { signal: controller.signal });
      if (boardsRes.ok) {
        const bData = (await boardsRes.json()) as { boards?: BoardSummary[] };
        setBoards(bData.boards ?? []);
      }
      setBootProgress(100);
      setBootStage("ready");
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === "AbortError";
      setError(
        aborted
          ? "Dashboard request timed out after 8 seconds. Retry or open an offline sandbox."
          : "Network error while loading your workspace."
      );
      setBootStage("ready");
      setBootProgress(100);
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadBoardsAndWorkspaces();
  }, [loadBoardsAndWorkspaces]);

  useEffect(() => {
    if (!createOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCreateOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [createOpen]);

  async function handleCreateBoard(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          workspaceId: selectedWorkspaceId || undefined,
          companyTab: newCompanyTab,
          visibility: newVisibility,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        board?: BoardSummary;
        message?: string;
      };
      if (!res.ok || !data.board) {
        setCreateError(data.message || "Could not create board.");
        return;
      }
      setCreateOpen(false);
      setNewTitle("");
      router.push(`/room/${encodeURIComponent(data.board.roomId)}`);
    } catch {
      setCreateError("Network error while creating board.");
    } finally {
      setCreating(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.push("/login");
    router.refresh();
  }

  const visibleBoards = boards.filter((b) =>
    selectedWorkspaceId ? b.workspaceId === selectedWorkspaceId : true
  );
  const activeOrg = orgs.find((o) => o.id === selectedOrgId);

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <header
        className="sticky top-0 z-30 border-b backdrop-blur"
        style={{
          backgroundColor: "var(--vc-surface-glass)",
          borderColor: "var(--vc-border)",
        }}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="inline-flex items-center gap-2 font-bold">
              <span
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg"
                style={{
                  backgroundColor: "var(--vc-accent)",
                  color: "var(--vc-accent-contrast)",
                }}
                aria-hidden="true"
              >
                <Sparkles className="h-4 w-4" />
              </span>
              <span>VeloCanvas</span>
            </Link>

            {orgs.length > 0 && (
              <label className="inline-flex items-center gap-1.5 text-xs">
                <Building2 className="h-4 w-4" style={{ color: "var(--vc-text-muted)" }} aria-hidden="true" />
                <span className="sr-only">Organization</span>
                <select
                  aria-label="Organization"
                  value={selectedOrgId}
                  onChange={(e) => void loadBoardsAndWorkspaces(e.target.value)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: "var(--vc-surface-elevated)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-text)",
                  }}
                >
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.plan})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <nav aria-label="Dashboard actions" className="flex flex-wrap items-center gap-2">
            <Link
              href="/demo"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:opacity-90"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
              }}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Replay Demo
            </Link>
            <button
              type="button"
              onClick={() => setPairOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:opacity-90"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
              }}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              Pair Phone
            </button>
            <Link
              href="/pricing"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:opacity-90"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
              }}
            >
              <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
              Pricing
            </Link>
            <Link
              href="/settings"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:opacity-90"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
              }}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              Settings
            </Link>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:opacity-90"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text-muted)",
              }}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <SandboxImportBanner
          workspaceId={selectedWorkspaceId || undefined}
          onImported={() => void loadBoardsAndWorkspaces(selectedOrgId)}
        />

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Your Boards</h1>
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              <ShieldCheck className="h-3.5 w-3.5" style={{ color: "var(--vc-success)" }} aria-hidden="true" />
              Hosted in the EU · {activeOrg?.name ?? "Personal Workspace"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-sm font-semibold shadow-sm transition hover:opacity-95"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New board
          </button>
        </div>

        {workspaces.length > 0 && (
          <div className="mb-6 flex flex-wrap items-center gap-2" role="tablist" aria-label="Workspaces">
            <button
              type="button"
              role="tab"
              aria-selected={selectedWorkspaceId === ""}
              onClick={() => setSelectedWorkspaceId("")}
              className="rounded-full border px-3.5 py-1.5 text-xs font-medium transition"
              style={
                selectedWorkspaceId === ""
                  ? {
                      backgroundColor: "var(--vc-accent)",
                      borderColor: "var(--vc-accent)",
                      color: "var(--vc-accent-contrast)",
                    }
                  : {
                      backgroundColor: "var(--vc-surface)",
                      borderColor: "var(--vc-border)",
                      color: "var(--vc-text-muted)",
                    }
              }
            >
              All workspaces
            </button>
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                type="button"
                role="tab"
                aria-selected={selectedWorkspaceId === ws.id}
                onClick={() => setSelectedWorkspaceId(ws.id)}
                className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition"
                style={
                  selectedWorkspaceId === ws.id
                    ? {
                        backgroundColor: "var(--vc-accent)",
                        borderColor: "var(--vc-accent)",
                        color: "var(--vc-accent-contrast)",
                      }
                    : {
                        backgroundColor: "var(--vc-surface)",
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text-muted)",
                      }
                }
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                {ws.name}
              </button>
            ))}
          </div>
        )}

        {serviceUnavailable && (
          <div
            role="status"
            className="mb-6 rounded-2xl border p-5 text-sm space-y-3"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-warning)",
            }}
          >
            <div className="space-y-1">
              <h2 className="text-base font-bold">Saved on this device</h2>
              <p className="text-xs" style={{ color: "var(--vc-text-muted)" }}>
                Cloud sync is not available in this preview yet. You can still open a local board that saves automatically in your browser, or try the interactive demo.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/room/sandbox-local"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--vc-accent)",
                  color: "var(--vc-accent-contrast)",
                }}
              >
                Open Local Sandbox
              </Link>
              <Link
                href="/demo"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-4 text-xs font-medium"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                }}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Watch Demo
              </Link>
              <button
                type="button"
                onClick={() => void loadBoardsAndWorkspaces(selectedOrgId)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-4 text-xs font-medium"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                }}
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border p-4 text-sm"
            style={{
              borderColor: "var(--vc-danger)",
              backgroundColor: "color-mix(in srgb, var(--vc-danger) 10%, transparent)",
            }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 animate-pulse rounded-xl border"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                }}
              />
            ))}
          </div>
        ) : visibleBoards.length === 0 ? (
          <div
            className="rounded-2xl border border-dashed p-12 text-center"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-border-strong)",
            }}
          >
            <LayoutGrid className="mx-auto h-10 w-10" style={{ color: "var(--vc-text-muted)" }} aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold">No boards yet</h2>
            <p className="mt-1 text-sm" style={{ color: "var(--vc-text-muted)" }}>
              Create your first spatial board or explore the live animated showcase.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="min-h-[44px] rounded-lg px-4 text-sm font-semibold"
                style={{
                  backgroundColor: "var(--vc-accent)",
                  color: "var(--vc-accent-contrast)",
                }}
              >
                Create board
              </button>
              <Link
                href="/demo"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-4 text-sm font-medium"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                }}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Replay Interactive Demo
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleBoards.map((board) => (
              <Link
                key={board.id}
                href={`/room/${encodeURIComponent(board.roomId)}`}
                className="group flex flex-col justify-between rounded-xl border p-5 transition hover:-translate-y-0.5 hover:shadow-lg"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold tracking-tight group-hover:underline">
                      {board.title}
                    </h2>
                    <span
                      className="rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase"
                      style={{
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text-muted)",
                      }}
                    >
                      {board.visibility}
                    </span>
                  </div>
                  <p className="mt-1 text-xs capitalize" style={{ color: "var(--vc-text-muted)" }}>
                    {board.companyTab.replace("_", " ")} · {board.role}
                  </p>
                </div>
                <p className="mt-6 text-[11px]" style={{ color: "var(--vc-text-muted)" }}>
                  Updated {new Date(board.updatedAt).toLocaleDateString()}
                </p>
              </Link>
            ))}
          </div>
        )}
      </main>

      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-board-title"
        >
          <form
            onSubmit={handleCreateBoard}
            className="w-full max-w-md rounded-2xl border p-6 shadow-2xl"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-border-strong)",
            }}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 id="create-board-title" className="text-lg font-bold">
                Create new board
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5"
                style={{ color: "var(--vc-text-muted)" }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="mb-3 rounded-lg border p-2.5 text-xs"
                style={{ borderColor: "var(--vc-danger)" }}
              >
                {createError}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label htmlFor="board-title" className="mb-1 block text-xs font-medium">
                  Board title
                </label>
                <input
                  id="board-title"
                  type="text"
                  required
                  placeholder="Q1 Architecture & Launch Plan"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full rounded-lg border px-3 py-2.5 text-sm"
                  style={{
                    backgroundColor: "var(--vc-surface-elevated)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-text)",
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="board-tab" className="mb-1 block text-xs font-medium">
                    Use case
                  </label>
                  <select
                    id="board-tab"
                    value={newCompanyTab}
                    onChange={(e) => setNewCompanyTab(e.target.value)}
                    className="w-full rounded-lg border px-2.5 py-2 text-xs"
                    style={{
                      backgroundColor: "var(--vc-surface-elevated)",
                      borderColor: "var(--vc-border)",
                      color: "var(--vc-text)",
                    }}
                  >
                    <option value="engineering">Engineering</option>
                    <option value="sales">Sales</option>
                    <option value="product_ops">Product Ops</option>
                    <option value="agencies">Agencies</option>
                    <option value="regulated_enterprise">Enterprise</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="board-visibility" className="mb-1 block text-xs font-medium">
                    Visibility
                  </label>
                  <select
                    id="board-visibility"
                    value={newVisibility}
                    onChange={(e) => setNewVisibility(e.target.value)}
                    className="w-full rounded-lg border px-2.5 py-2 text-xs"
                    style={{
                      backgroundColor: "var(--vc-surface-elevated)",
                      borderColor: "var(--vc-border)",
                      color: "var(--vc-text)",
                    }}
                  >
                    <option value="workspace">Workspace</option>
                    <option value="org">Organization</option>
                    <option value="private">Private</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-h-[40px] rounded-lg border px-4 text-xs font-medium"
                style={{ borderColor: "var(--vc-border)" }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="min-h-[40px] rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: "var(--vc-accent)",
                  color: "var(--vc-accent-contrast)",
                }}
              >
                {creating ? "Creating…" : "Create & open"}
              </button>
            </div>
          </form>
        </div>
      )}

      <PairMobileModal
        open={pairOpen}
        boardId={visibleBoards[0]?.id}
        roomId={visibleBoards[0]?.roomId}
        onClose={() => setPairOpen(false)}
      />

      <BootProgressOverlay
        stage={bootStage}
        progress={bootProgress}
        error={error}
        onContinueOffline={() => {
          setBootStage("ready");
          setBootProgress(100);
          setLoading(false);
          router.push("/room/sandbox-local");
        }}
        onRetry={() => void loadBoardsAndWorkspaces(selectedOrgId)}
      />
    </div>
  );
}
