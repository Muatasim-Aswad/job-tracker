import { describe, expect, it } from "vitest";
import { permissionOrigin } from "./serverPermission";

describe("server permission origins", () => {
  it.each([
    ["http://localhost:3456", "http://localhost"],
    ["http://[::1]:3456", "http://[::1]"],
    ["https://tracker.example:8443", "https://tracker.example"],
    ["https://tracker.example", "https://tracker.example"],
  ])("only drops the port for Firefox on %s", (server, host) => {
    expect(permissionOrigin(server, true)).toBe(host);
    expect(permissionOrigin(server, false)).toBe(server);
  });
});
