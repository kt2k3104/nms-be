// null = global administrator; [] = no grants (deny by default).
export type SiteScope = readonly string[] | null;

export function canAccessSite(scope: SiteScope, siteId: string): boolean {
  return scope === null || scope.includes(siteId);
}
