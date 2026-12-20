type LinkAction = 'map' | 'evidence';
type PlacementBase = Readonly<{
  sourceId: string; revision: string; wireSectionId: string;
  courseId: string; moduleId: string;
}>;
type PlacementMapping = PlacementBase & (
  Readonly<{kind: 'module'; targetSectionId?: never; passageIds?: never}> |
  Readonly<{kind?: 'section'; targetSectionId: string; passageIds: readonly string[]}>
);
type MeridianProfile = Readonly<{ enabled: boolean; origin: string; mappings: readonly PlacementMapping[] }>;
const ID = /^[a-zA-Z0-9_-]{1,128}$/;
const PASSAGE = /^[a-zA-Z0-9_-]{1,80}(?::[0-9]{1,8})?$/;

// This profile must be obtained from the active, tenant-scoped provider grant, never discovery or response data.
export function validateMeridianProtectedLink(
  profile: MeridianProfile | undefined,
  wire: Readonly<{action: LinkAction; sourceId: string; revision: string; sectionId: string; href: string}>,
): string | null {
  if (!profile?.enabled || (wire.action !== 'map' && wire.action !== 'evidence') ||
      typeof wire.href !== 'string' || wire.href.length > 1024) return null;
  let origin: URL; let link: URL;
  try {
    origin = new URL(profile.origin);
    if (origin.protocol !== 'https:' || origin.origin !== profile.origin || origin.username || origin.password) return null;
    link = new URL(wire.href, origin);
  } catch { return null; }
  const matches = profile.mappings.filter(m => m.sourceId === wire.sourceId &&
    m.revision === wire.revision && m.wireSectionId === wire.sectionId);
  if (matches.length !== 1) return null;
  const m = matches[0]!;
  if (![m.sourceId,m.revision,m.wireSectionId,m.courseId,m.moduleId].every(x => typeof x === 'string' && ID.test(x))) return null;
  const base = '/courses/'+m.courseId+'/modules/'+m.moduleId;
  if (m.kind === 'module') {
    if (wire.action !== 'map' || m.targetSectionId !== undefined || m.passageIds !== undefined) return null;
    const canonical = base+'?'+new URLSearchParams({rev:m.revision}).toString();
    return wire.href === canonical && link.origin === profile.origin ? profile.origin+canonical : null;
  }
  if ((m.kind !== undefined && m.kind !== 'section') ||
      typeof m.targetSectionId !== 'string' || !ID.test(m.targetSectionId) ||
      !Array.isArray(m.passageIds)) return null;
  const keys = wire.action === 'evidence' ? ['section','p','rev'] : ['section','rev'];
  const query = [...link.searchParams.entries()];
  if (query.length !== keys.length || query.some(([k],i) => k !== keys[i])) return null;
  if (link.searchParams.get('section') !== m.targetSectionId || link.searchParams.get('rev') !== m.revision) return null;
  const p = link.searchParams.get('p');
  if (wire.action === 'evidence' && (!p || !PASSAGE.test(p) || !m.passageIds.includes(p))) return null;
  const params = new URLSearchParams({section:m.targetSectionId});
  if (p) params.set('p',p);
  params.set('rev',m.revision);
  const canonical = base+'?'+params.toString()+'#section-'+m.targetSectionId;
  // Require the prescribed relative wire representation and byte-canonical query/fragment.
  if (wire.href !== canonical || link.origin !== profile.origin) return null;
  return profile.origin + canonical;
}
