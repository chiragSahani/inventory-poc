import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { server } from "../../test/server";
import { PhoneAlerts } from "./PhoneAlerts";

const ok = (data: unknown) => HttpResponse.json({ success: true, data, error: null, meta: null });

function fakePush(permission: NotificationPermission, existing: object | null = null) {
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/x", toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "k", auth: "a" } }), unsubscribe: vi.fn() };
  const pushManager = { getSubscription: vi.fn(async () => existing), subscribe: vi.fn(async () => sub) };
  const reg = { pushManager };
  vi.stubGlobal("Notification", Object.assign(function Notification() {}, { permission, requestPermission: vi.fn(async () => "granted") }));
  vi.stubGlobal("PushManager", function PushManager() {});
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => reg, ready: Promise.resolve(reg) } });
  return pushManager;
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("PhoneAlerts", () => {
  it("should say the browser can't show alerts when it has no push support", async () => {
    render(<PhoneAlerts />);
    expect(await screen.findByText(/This browser can't show alerts/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("should ask an iPhone user to add the app to the Home Screen first", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)");
    render(<PhoneAlerts />);
    expect(await screen.findByText(/tap Share, then Add to Home Screen/)).toBeInTheDocument();
  });

  it("should turn alerts on and save this device when tapped", async () => {
    const pushManager = fakePush("default");
    let saved: unknown = null;
    server.use(
      http.get("/api/me/push", () => ok({ publicKey: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U" })),
      http.put("/api/me/push", async ({ request }) => {
        saved = await request.json();
        return ok({ subscribed: true });
      }),
    );
    render(<PhoneAlerts />);
    await userEvent.click(await screen.findByRole("button", { name: "Turn on alerts" }));
    expect(await screen.findByRole("button", { name: "Turn off" })).toBeInTheDocument();
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(saved).toMatchObject({ endpoint: "https://fcm.googleapis.com/fcm/send/x" });
  });

  it("should explain when the server has no alert keys yet", async () => {
    fakePush("default");
    server.use(http.get("/api/me/push", () => ok({ publicKey: null })));
    render(<PhoneAlerts />);
    await userEvent.click(await screen.findByRole("button", { name: "Turn on alerts" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Phone alerts aren't set up on the server yet.");
  });

  it("should say alerts are blocked when the person said no before", async () => {
    fakePush("denied");
    render(<PhoneAlerts />);
    expect(await screen.findByText(/Alerts are blocked for this app/)).toBeInTheDocument();
  });
});
