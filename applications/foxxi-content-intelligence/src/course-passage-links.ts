/** Operator-reviewed links for already published, portable course passages.
 * No fetching, request-provided destinations, credentials, or inferred course equivalences.
 */
const MERIDIAN = 'https://meridian-learning-267175657593.us-east1.run.app';
const slug = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/;
const prose = /^prose:[0-9]{1,4}$/;
export interface PublishedPassageLink {
  courseId: string;
  authoredBy: string;
  sectionId: string;
  quote: string;
  href: string;
}
export function safeMeridianPassageHref(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > 900) return;
  try {
    const u = new URL(raw);
    if (u.origin !== MERIDIAN || u.username || u.password) return;
    const part = u.pathname.split('/');
    if (part.length !== 5 || part[1] !== 'courses' || part[3] !== 'modules' || !slug.test(part[2]!) || !slug.test(part[4]!)) return;
    const s = u.searchParams.get('section'), p = u.searchParams.get('p');
    const keys = [...u.searchParams.keys()];
    if (keys.length !== 2 || !s || !slug.test(s) || !p || !prose.test(p) || u.hash !== '#section-' + s) return;
    return u.href;
  } catch { return; }
}
export function publishedPassageLinks(config: string | undefined): readonly PublishedPassageLink[] {
  if (!config || config.length > 65536) return [];
  try {
    const rows: unknown = JSON.parse(config);
    if (!Array.isArray(rows) || rows.length > 128) return [];
    return rows.flatMap((r: Partial<PublishedPassageLink> | null) => {
      if (!r || typeof r.courseId !== 'string' || !slug.test(r.courseId) ||
          typeof r.sectionId !== 'string' || !slug.test(r.sectionId) ||
          typeof r.authoredBy !== 'string' || !r.authoredBy.startsWith('did:') || r.authoredBy.length > 250 ||
          typeof r.quote !== 'string' || r.quote.length < 12 || r.quote.length > 300) return [];
      const href = safeMeridianPassageHref(r.href);
      return href ? [{ courseId: r.courseId, authoredBy: r.authoredBy, sectionId: r.sectionId, quote: r.quote, href }] : [];
    });
  } catch { return []; }
}
export function matchedMeridianPassage(links: readonly PublishedPassageLink[], courseId: string, authoredBy: string, sectionId: string, quote: string): string | undefined {
  const hits = links.filter(x => x.courseId === courseId && x.authoredBy === authoredBy && x.sectionId === sectionId && x.quote === quote);
  return hits.length === 1 ? hits[0]!.href : undefined;
}
