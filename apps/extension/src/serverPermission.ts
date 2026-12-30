// Firefox match patterns cannot include ports. Keep the port on the actual request URL.
export function permissionOrigin(server: string, firefox: boolean): string {
  if (!firefox) return server;
  const url = new URL(server);
  url.port = "";
  return url.origin;
}
