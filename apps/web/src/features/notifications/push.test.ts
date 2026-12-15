import { afterEach, expect, it, vi } from "vitest";
import { enablePush, disablePush, pushEnabled } from "./push";
import { request } from "../../infra/http";
vi.mock("../../infra/http", () => ({ request: vi.fn() }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each(["default", "granted"] as const)(
  "registers push from a user action when browser permission is %s",
  async (permission) => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    vi.stubGlobal("Notification", { permission, requestPermission });
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const subscription = {
      endpoint: "https://fcm.googleapis.com/test",
      toJSON: () => ({
        endpoint: "https://fcm.googleapis.com/test",
        keys: { p256dh: "public", auth: "auth" },
      }),
      unsubscribe,
    };
    const subscribe = vi.fn().mockResolvedValue(subscription);
    const registration = {
      pushManager: { getSubscription: vi.fn().mockResolvedValue(null), subscribe },
    };
    vi.stubGlobal("navigator", {
      serviceWorker: {
        ready: Promise.resolve(registration),
        getRegistration: vi.fn().mockResolvedValue({
          pushManager: { getSubscription: vi.fn().mockResolvedValue(subscription) },
        }),
      },
    });
    vi.mocked(request)
      .mockResolvedValueOnce({ application_server_key: "BA" })
      .mockResolvedValue(undefined);
    await enablePush();
    expect(requestPermission).toHaveBeenCalledTimes(permission === "default" ? 1 : 0);
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array([4]),
    });
    expect(request).toHaveBeenCalledWith("/notifications/push-subscriptions", {
      method: "POST",
      signal: expect.any(AbortSignal),
      body: JSON.stringify(subscription.toJSON()),
    });
    await disablePush();
    expect(unsubscribe).toHaveBeenCalledOnce();
  },
);

it("explains blocked permission without attempting a subscription", async () => {
  const requestPermission = vi.fn().mockResolvedValue("denied");
  vi.stubGlobal("Notification", { permission: "denied", requestPermission });
  await expect(enablePush()).rejects.toThrow("Allow notifications in your browser settings.");
  expect(requestPermission).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it("bounds a browser subscription that never completes", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("navigator", {
    serviceWorker: {
      ready: Promise.resolve({
        pushManager: {
          getSubscription: async () => null,
          subscribe: () => new Promise(() => {}),
        },
      }),
    },
  });
  vi.mocked(request).mockResolvedValue({ application_server_key: "BA" });
  const pending = enablePush();
  const rejected = expect(pending).rejects.toThrow(
    "Browser push registration timed out. Try again.",
  );
  await vi.advanceTimersByTimeAsync(60001);
  await rejected;
});

it("rolls back a new subscription if saving fails and verifies server enrollment", async () => {
  const unsubscribe = vi.fn().mockResolvedValue(true);
  const subscription = {
    toJSON: () => ({
      endpoint: "https://fcm.googleapis.com/test",
      keys: { auth: "secret", p256dh: "public" },
    }),
    unsubscribe,
  };
  const getSubscription = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(subscription);
  const worker = { pushManager: { getSubscription, subscribe: async () => subscription } };
  vi.stubGlobal("navigator", {
    serviceWorker: { ready: Promise.resolve(worker), getRegistration: async () => worker },
  });
  vi.stubGlobal("PushManager", {});
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("isSecureContext", true);
  vi.mocked(request)
    .mockResolvedValueOnce({ application_server_key: "BA" })
    .mockRejectedValueOnce(new Error("offline"));
  await expect(enablePush()).rejects.toThrow("offline");
  expect(unsubscribe).toHaveBeenCalledOnce();
  vi.mocked(request).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect(await pushEnabled()).toBe(false);
  expect(request).toHaveBeenLastCalledWith(
    "/notifications/push-subscriptions/status",
    expect.objectContaining({ body: JSON.stringify(subscription.toJSON()) }),
  );
  expect(await pushEnabled()).toBe(true);
});

it("saves a slow first subscription that takes longer than ten seconds", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Notification", { permission: "granted" });
  const value = {
    endpoint: "https://fcm.googleapis.com/new",
    keys: { auth: "secret", p256dh: "public" },
  };
  const worker = {
    pushManager: {
      getSubscription: async () => null,
      subscribe: async () => {
        await new Promise((resolve) => setTimeout(resolve, 15000));
        return { toJSON: () => value };
      },
    },
  };
  vi.stubGlobal("navigator", { serviceWorker: { ready: Promise.resolve(worker) } });
  vi.mocked(request)
    .mockResolvedValueOnce({ application_server_key: "BA" })
    .mockResolvedValueOnce(undefined);
  const pending = enablePush();
  await vi.advanceTimersByTimeAsync(15001);
  await pending;
  expect(request).toHaveBeenLastCalledWith(
    "/notifications/push-subscriptions",
    expect.objectContaining({ body: JSON.stringify(value) }),
  );
});
