import { request } from "../../infra/http";

export function pushSupported(): boolean {
  return (
    typeof Notification !== "undefined" &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in globalThis &&
    globalThis.isSecureContext
  );
}

async function within<T>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error(message)), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timeout!);
  }
}

function registration(): Promise<ServiceWorkerRegistration> {
  return within(
    navigator.serviceWorker.ready,
    5000,
    "Notification service is not ready. Reload the app and try again.",
  );
}

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const value = atob(
    key.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (key.length % 4)) % 4),
  );
  return Uint8Array.from(value, (c) => c.charCodeAt(0));
}

function subscriptionBody(subscription: PushSubscription): string {
  const { endpoint, keys } = subscription.toJSON();
  return JSON.stringify({ endpoint, keys });
}

export async function pushEnabled(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const worker = await navigator.serviceWorker.getRegistration();
  const subscription = await worker?.pushManager.getSubscription();
  if (!subscription) return false;
  return request<boolean>("/notifications/push-subscriptions/status", {
    method: "POST",
    signal: AbortSignal.timeout(8000),
    body: subscriptionBody(subscription),
  });
}

export async function enablePush(): Promise<void> {
  const permission =
    Notification.permission === "granted" || Notification.permission === "denied"
      ? Notification.permission
      : await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Allow notifications in your browser settings.");
  const config = await request<{ application_server_key: string | null }>(
    "/notifications/push-key",
    { signal: AbortSignal.timeout(8000) },
  );
  if (!config.application_server_key)
    throw new Error("Push notifications are disabled on this server.");
  const worker = await registration();
  const current = await worker.pushManager.getSubscription();
  const desired = keyBytes(config.application_server_key);
  const old = new Uint8Array(current?.options.applicationServerKey ?? new ArrayBuffer(0));
  const reuse =
    current && old.length === desired.length && desired.every((byte, i) => byte === old[i]);
  if (!reuse) await current?.unsubscribe();
  const subscription = reuse
    ? current
    : await within(
        worker.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: desired,
        }),
        60000,
        "Browser push registration timed out. Try again.",
      );
  try {
    await request("/notifications/push-subscriptions", {
      method: "POST",
      signal: AbortSignal.timeout(8000),
      body: subscriptionBody(subscription),
    });
  } catch (error) {
    if (!reuse) await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function disablePush(): Promise<void> {
  const worker = await navigator.serviceWorker.getRegistration();
  const subscription = await worker?.pushManager.getSubscription();
  if (!subscription) return;
  await request("/notifications/push-subscriptions", {
    method: "DELETE",
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  await subscription.unsubscribe();
}
