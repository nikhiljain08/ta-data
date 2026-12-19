const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(s: string): boolean {
  return UUID.test(s);
}

// Only these routes use org-based redirects.
export function needsMembership(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/clients" ||
    pathname === "/o" ||
    pathname.startsWith("/o/")
  );
}

export function decideRedirect(pathname: string, orgIds: string[] | null): string | null {
  if (!needsMembership(pathname) || orgIds === null) return null;
  if (orgIds.length === 0) return "/onboarding";
  if (pathname === "/") return orgIds.length === 1 ? `/o/${orgIds[0]}` : "/clients";
  return null;
}
