import { beforeEach, describe, expect, it, vi } from "vitest";

// changeStaffPassword (MAK-028): only a session that must replace a temporary password may set
// one through this action. Everything it calls is replaced, so only its own checks run.
const updateUser = vi.fn(async () => ({ error: null }));
const session = { must_change_password: false, username: "kofi", mfa_required: false, mfa_verified: false };
const client = {
  auth: { getClaims: vi.fn(async () => ({ data: { claims: { sub: "u1" } } })), updateUser },
  rpc: vi.fn(async () => ({ data: { ...session, must_change_password: false } })),
};

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const deployment = { kind: "cloud" };
vi.mock("@makola/config", () => ({ workspaceInstanceId: vi.fn(), readDeployment: () => deployment.kind }));
vi.mock("@makola/auth", () => ({ safeNextPath: () => null }));
vi.mock("@makola/auth/server", () => ({
  clearSessionCookies: vi.fn(),
  createEphemeralClient: vi.fn(),
  createSessionClient: vi.fn(),
  isStaffClaims: () => true,
}));
vi.mock("@makola/database/admin", () => ({
  beginStaffSignIn: vi.fn(),
  endPasswordSession: vi.fn(),
  finishStaffSignIn: vi.fn(),
  passwordSignIn: vi.fn(),
  recordStaffPasswordChanged: vi.fn(async () => undefined),
  startStaffSessionFamily: vi.fn(),
}));
vi.mock("./landing", () => ({ landingAfterSignIn: vi.fn(), openInstance: vi.fn() }));
vi.mock("./password", () => ({ newPasswordProblem: () => null }));
vi.mock("./request", () => ({ clientIpHash: vi.fn(), padResponse: vi.fn() }));
vi.mock("./staff", () => ({
  currentStaffApp: vi.fn(),
  fetchWorkspaces: vi.fn(async () => []),
  requireStaff: vi.fn(async () => ({ client, session })),
}));

const { changeStaffPassword } = await import("./staff-actions");

const form = () => {
  const data = new FormData();
  data.set("password", "a-new-password-1");
  data.set("confirm", "a-new-password-1");
  return data;
};

describe("changeStaffPassword (MAK-028)", () => {
  beforeEach(() => updateUser.mockClear());

  it("refuses a session that has no temporary password to replace", async () => {
    session.must_change_password = false;
    const state = await changeStaffPassword({}, form());
    expect(state.error).toMatch(/does not need changing/);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("sets the password when a reset asked for a new one", async () => {
    session.must_change_password = true;
    await changeStaffPassword({}, form()).catch(() => undefined);
    expect(updateUser).toHaveBeenCalledWith({ password: "a-new-password-1" });
  });

  it("sends a change on a shop server to the online Admin (ADR-157)", async () => {
    session.must_change_password = true;
    deployment.kind = "site";
    const state = await changeStaffPassword({}, form());
    deployment.kind = "cloud";
    expect(state.error).toMatch(/online Admin/);
    expect(updateUser).not.toHaveBeenCalled();
  });
});
