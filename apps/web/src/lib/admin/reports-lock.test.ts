import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Reports locks with Finance (ADR-121, amended 2026-12-26): while a code is due the page reads
 * nothing and shows the code card, and the card's action checks the code on the caller's own
 * session. The app alias is not resolved under Vitest, so every module the page uses is mocked.
 */

const financeLock = vi.fn();
const loadSalesReport = vi.fn();
const divisionOutlets = vi.fn();
const requireWorkspace = vi.fn();
const verifyAuthenticatorCode = vi.fn();
const client = { tag: "session client" };

vi.mock("server-only", () => ({}));
vi.mock("@makola/ui", () => ({ Notice: () => null }));
vi.mock("@/components/admin/AdminShell", () => ({ AdminShell: () => null }));
vi.mock("@/components/admin/admin.module.css", () => ({ default: {} }));
vi.mock("@/components/admin/finance/FinanceCodeGate", () => ({ FinanceCodeGate: () => null }));
vi.mock("@/components/admin/reports/ReportsView", () => ({ ReportsView: () => null }));
vi.mock("@/lib/admin/division", () => ({ showOf: () => "all" }));
vi.mock("@/lib/admin/division-server", () => ({ ADMIN_DIVISION_KEYS: ["admin.kitchen", "admin.store"] }));
vi.mock("./division-server", () => ({ ADMIN_DIVISION_KEYS: ["admin.kitchen", "admin.store"] }));
vi.mock("@/lib/admin/report-periods", () => ({ periodOf: () => ({ from: "2026-12-26", to: "2026-12-26" }) }));
vi.mock("@/lib/admin/reports", () => ({ resolveRange: () => ({ from: "2026-12-26", to: "2026-12-26" }) }));
vi.mock("@/lib/admin/reports-server", () => ({ divisionOutlets, loadSalesReport }));
vi.mock("@/lib/admin/finance-lock-server", () => ({ financeLock }));
vi.mock("./finance-lock-server", () => ({ verifyAuthenticatorCode }));
vi.mock("@/lib/auth/staff", () => ({ requireWorkspace }));

const { default: ReportsPage } = await import("../../app/admin/(console)/reports/page");
const { unlockReports } = await import("./reports-actions");

/** The props of the element the page returns, and of its first child. */
function rendered(element: unknown) {
  const el = element as { props: { children: { type: { name?: string }; props: Record<string, unknown> } } };
  return el.props.children;
}

beforeEach(() => {
  vi.clearAllMocks();
  requireWorkspace.mockResolvedValue({ context: { client }, instances: [] });
  divisionOutlets.mockResolvedValue([{ id: "outlet-1", division: "kitchen", today: "2026-12-26" }]);
  loadSalesReport.mockResolvedValue({ ok: false, reason: "failed" });
});

describe("the Reports page", () => {
  it("reads nothing and shows the code card while Finance is locked", async () => {
    financeLock.mockResolvedValue({ locked: true, minutes: 15 });
    const page = await ReportsPage({ searchParams: Promise.resolve({}) } as never);
    expect(financeLock).toHaveBeenCalledWith(client);
    expect(loadSalesReport).not.toHaveBeenCalled();
    const gate = rendered(page);
    expect(gate.props).toMatchObject({ title: "Reports", minutes: 15, opens: "reports" });
  });

  it("tells staff without reports.view that it is for managers, not to enter a code", async () => {
    divisionOutlets.mockResolvedValue([]);
    financeLock.mockResolvedValue({ locked: true, minutes: 15 });
    const page = await ReportsPage({ searchParams: Promise.resolve({}) } as never);
    expect(financeLock).not.toHaveBeenCalled();
    expect(loadSalesReport).not.toHaveBeenCalled();
    expect(rendered(page).props).not.toHaveProperty("opens");
  });

  it("loads the report once Finance is open", async () => {
    financeLock.mockResolvedValue({ locked: false, minutes: 15 });
    await ReportsPage({ searchParams: Promise.resolve({}) } as never);
    expect(loadSalesReport).toHaveBeenCalledWith(client, ["outlet-1"], "2026-12-26", "2026-12-26");
  });
});

describe("unlockReports", () => {
  it("is open to anyone who can open Admin, and checks the code on their own session", async () => {
    verifyAuthenticatorCode.mockResolvedValue(null);
    await expect(unlockReports({ code: "123456" })).resolves.toEqual({ ok: true });
    expect(requireWorkspace).toHaveBeenCalledWith(["admin.kitchen", "admin.store"]);
    expect(verifyAuthenticatorCode).toHaveBeenCalledWith(client, "123456");
  });

  it("passes on a refused code", async () => {
    const refusal = { ok: false, error: "That code is not valid", field: "code" };
    verifyAuthenticatorCode.mockResolvedValue(refusal);
    await expect(unlockReports({ code: "000000" })).resolves.toEqual(refusal);
  });
});
