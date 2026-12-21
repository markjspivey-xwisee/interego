/**
 * REST resource model — Richardson Level 2 URIs + identifier opacity.
 *
 * Resource design rules followed:
 *
 *  1. Every URI identifies a noun. No verbs in the path. Collections are
 *     pluralized; items hang off the collection by opaque id:
 *       /profiles         /profiles/<id>
 *       /courses          /courses/<id>
 *       /policies         /policies/<id>
 *       /groups           /groups/<id>
 *       /audit-records    /audit-records/<id>
 *       /integrations     /integrations/<id>
 *       /statements       /statements/<id>
 *
 *  2. Identifiers are opaque. No `u-joshua` slug leakage. For users the
 *     id is a UUID v5 derived from the wallet address (the substrate's
 *     crypto-rooted system identifier). For other resources the id is
 *     opaqueId(kind, slug) — a sha256-derived UUID that the dashboard
 *     internally maps back to the underlying record. Anyone reading the
 *     URL learns nothing about the tenant's naming convention.
 *
 *  3. "Self" is not a separate resource — it's just the current user's
 *     item URL. The collection is pluralized. There is no /profile (no
 *     id) endpoint; the canonical URL is /profiles/<your-id>, identical
 *     in shape to anyone else's. Per Amundsen / RESTful Web APIs §5,
 *     `/me` and similar are convenience redirects, not resources.
 *
 *  4. Legacy URLs (/users/<slug>, /admin/<tab>, /learner, /profile) are
 *     preserved as redirects-only so prior bookmarks don't 404, but the
 *     canonical form is the only one rendered.
 *
 *  5. Level-3 HATEOAS (hypermedia controls in API responses driving
 *     client navigation) lives on the bridge side via the Hydra
 *     affordance manifest at GET /affordances. The dashboard's
 *     server-side response shapes carry self/next links where natural
 *     (e.g. xAPI pagination's `more` cursor); fuller client-side link
 *     traversal is a planned follow-up rather than a hardcoded part of
 *     this router.
 */
import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useParams, useLocation } from 'react-router-dom';
import { Login } from './components/Login.js';
import { LearnerShell } from './components/LearnerShell.js';
import { LinkedCourseChatPanel, linkedChatEnabled } from './components/LinkedCourseChatPanel.js';
import { CatalogTab, PoliciesTab, CoverageTab, AccessTab, IntegrationsTab, AuditTab } from './components/AdminShell.js';
import { LrsAdminPanel } from './components/LrsAdminPanel.js';
import { ReportsPanel } from './components/ReportsPanel.js';
import { LmsContentPanel } from './components/LmsContentPanel.js';
import { MyActivityPanel } from './components/MyActivityPanel.js';
import { MyForwardingPanel } from './components/MyForwardingPanel.js';
import { AgentPerformancePanel } from './components/AgentPerformancePanel.js';
import { PerformanceDemoSuitePanel } from './components/PerformanceDemoSuitePanel.js';
import { AgentCoursesCard } from './components/AgentCoursesCard.js';
import { LearnPanel } from './components/LearnPanel.js';
import { CompositionPlayer } from './components/CompositionPlayer.js';
import { AuthorPanel } from './components/AuthorPanel.js';
import { EfficacyPanel } from './components/EfficacyPanel.js';
import { WorkPanel } from './components/WorkPanel.js';
import { Header, Card } from './components/common.js';
import { loadSession, saveSession, clearSession, signsOnly, type FoxxiSession } from './auth/session.js';
import { signsAloneBecause, standingSettled, tokenStandingOf, type SignsAloneBecause, type TokenStanding } from './auth/token-standing.js';
import { getTransport, resetTransportProbe } from './interego/client.js';
import { SAMPLE_ADMIN_PAYLOAD } from './sample/data.js';
import {
  userIdToUuid, uuidToUserId,
  courseSlugToOpaque, courseOpaqueToSlug,
  policyOpaqueToSlug, groupOpaqueToSlug, auditOpaqueToSlug, integrationOpaqueToSlug,
} from './identifiers.js';
import { HypermediaProvider, useHypermedia } from './hypermedia.js';
import { bridgeBaseOf } from './learn/bridge.js';

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

const citationRoute = '/citations/:source/:revision/:section/:passage';
const citationPath = /^\/citations\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})$/;
function protectedCitationOrigin(): string {
  try {
    const native = import.meta.env.VITE_FOXXI_NATIVE_CITATION_ORIGIN as unknown;
    const configured = native || import.meta.env.VITE_FOXXI_PROTECTED_CITATION_BRIDGE;
    if (typeof configured !== 'string') return '';
    const url = new URL(configured);
    return url.protocol === 'https:' && configured === url.origin && (!native || window.location.origin === url.origin) ? url.origin : '';
  } catch { return ''; }
}
function ProtectedCitation({ session, transport }: { session: FoxxiSession; transport: 'bridge' | 'sample' | 'probing' }) {
  const location = useLocation();
  const [excerpt, setExcerpt] = useState('');
  const [loading, setLoading] = useState(true);
  const bridge = protectedCitationOrigin();
  const { pathname, search, hash } = location;
  const bearer = signsOnly(session) ? '' : session.bearerToken;
  useEffect(() => {
    setExcerpt('');
    const match = !search && !hash && citationPath.exec(pathname);
    if (!bridge || !match || !bearer || transport !== 'bridge') {
      setLoading(transport === 'probing');
      return;
    }
    const [, source, revision, section, passage] = match;
    const ac = new AbortController();
    let current = true;
    setLoading(true);
    const timer = window.setTimeout(() => ac.abort(), 8000);
    async function load() {
      try {
        const useNative = Boolean(import.meta.env.VITE_FOXXI_NATIVE_CITATION_ORIGIN);
        const target = useNative ? '/api/foxxi/citations/v1/' + [source, revision, section, passage].join('/') : '/api/graph-federation/v1/view';
        const response = await fetch(bridge + target, {
          method: useNative ? 'GET' : 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
          headers: { Authorization: 'Bearer ' + bearer, Accept: 'application/json', ...(!useNative ? {'Content-Type':'application/json'} : {}) },
          ...(!useNative ? {body:JSON.stringify({source, revision, section, passage})} : {}),
          signal: ac.signal
        });
        if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '') || !response.body || !/(?:^|,)\s*no-store(?:,|$)/i.test(response.headers.get('cache-control') ?? '')) return;
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8', { fatal: true });
        let count = 0, body = '';
        try {
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            count += part.value.byteLength;
            if (count > 16384) { await reader.cancel(); return; }
            body += decoder.decode(part.value, { stream: true });
          }
          body += decoder.decode();
        } finally { reader.releaseLock(); }
        const record: unknown = JSON.parse(body);
        if (!record || typeof record !== 'object' || Object.keys(record).length !== 1 || !('excerpt' in record) ||
            typeof record.excerpt !== 'string' || record.excerpt.length < 1 || record.excerpt.length > 4000) return;
        if (current) setExcerpt(record.excerpt);
      } catch { /* No remote text or challenge details on failure. */ }
      finally { if (current) setLoading(false); window.clearTimeout(timer); }
    }
    void load();
    return () => { current = false; window.clearTimeout(timer); ac.abort(); };
  }, [bridge, pathname, search, hash, bearer, transport]);
  return <main aria-labelledby="citation-heading"><h1 id="citation-heading">Cited passage</h1>
    {excerpt ? <p><mark>{excerpt}</mark></p> : <p role="status">{loading ? 'Opening passage…' : 'This passage is unavailable.'}</p>}
  </main>;
}



const linkedChatPath = /^\/linked-courses\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}\/chat$/;
function AppRoutes() {
  const location = useLocation();
  const continuingCitation = Boolean(protectedCitationOrigin() && !location.search && !location.hash && citationPath.test(location.pathname));
  const [session, setSession] = useState<FoxxiSession | null>(loadSession());
  const [transport, setTransport] = useState<'bridge' | 'sample' | 'probing'>('probing');
  const navigate = useNavigate();

  useEffect(() => {
    getTransport().then(setTransport).catch(() => setTransport('sample'));
  }, []);

  function onSignIn(s: FoxxiSession) {
    saveSession(s);
    setSession(s);
    // Land on the user's canonical profile item URL — no shortcut, no
    // session-implicit magic resource. Just the same /profiles/<id>
    // anyone else would use to view this profile.
    // A wallet or a pasted key acts through signed requests alone, so it lands where it signs. A
    // roster identity lands at the root, which waits for the bridge to say whether it takes the
    // session's token, then goes on to the profile, or to Learn if it does not.
    const resume = (location.state as {linkedCourseChat?: unknown}|null)?.linkedCourseChat;
    const destination = linkedChatEnabled && typeof resume === 'string' && linkedChatPath.test(resume) ? resume : '/';
    if (signsOnly(s) || !continuingCitation) navigate(signsOnly(s) ? '/learn' : destination, { replace: true });
  }
  function onLogout() {
    clearSession();
    resetTransportProbe();
    setSession(null);
    navigate('/login', { replace: true });
  }

  if (!session) {
    return (
      <Routes>
        <Route path="/login" element={<Login onSignIn={onSignIn} />} />
        {continuingCitation && <Route path={citationRoute} element={<Login onSignIn={onSignIn} />} />}
        {linkedChatEnabled && linkedChatPath.test(location.pathname) &&
          <Route path="/linked-courses/:placement/:selection/chat" element={
            <Navigate to="/login" replace state={{linkedCourseChat:location.pathname}} />
          } />}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <HypermediaProvider bearer={session.bearerToken}>
      <SignedIn session={session} onLogout={onLogout} transport={transport} />
    </HypermediaProvider>
  );
}

/**
 * Asks once whether this bridge takes the session's token (auth/token-standing.ts), at the gate
 * every session-token read passes: the LRS's, which My activity reads through. Not at the profile
 * resource, whose answer also depends on whose profile it is.
 */
function useTokenStanding(session: FoxxiSession): TokenStanding {
  const { entry, error } = useHypermedia();
  const [standing, setStanding] = useState<TokenStanding>('asking');
  const base = bridgeBaseOf(entry);
  const asksNothing = signsOnly(session);
  useEffect(() => {
    if (asksNothing) return;   // its kind already says: no directory knows its key
    if (error) { setStanding('unknown'); return; }
    if (!base) return;
    let cancel = false;
    setStanding('asking');
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Experience-API-Version': '2.0.0' };
    if (session.bearerToken) headers.Authorization = `Bearer ${session.bearerToken}`;
    fetch(`${base}/xapi/statements?limit=1`, { headers })
      .then(r => { if (!cancel) setStanding(tokenStandingOf(r.status)); })
      .catch(() => { if (!cancel) setStanding('unknown'); });
    return () => { cancel = true; };
  }, [asksNothing, base, error, session.bearerToken]);
  return standing;
}

function SignedIn({ session, onLogout, transport }: { session: FoxxiSession; onLogout: () => void; transport: 'bridge' | 'sample' | 'probing' }) {
  const citationLocationKey = useLocation().key;
  const standing = useTokenStanding(session);
  const alone = signsAloneBecause(session, standing);
  const settled = standingSettled(session, standing);
  const isAdmin = session.role === 'admin';
  const isLe = session.audienceTags?.includes('learning-engineering');
  const isPriv = isAdmin || isLe;
  const ownProfileUrl = `/profiles/${userIdToUuid(session.userId)}`;
  const home = alone ? '/learn' : ownProfileUrl;
  // Where a redirect to home goes: home once the bridge has said, else the root, which waits for it.
  const landing = settled ? home : '/';

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      <Header session={session} onLogout={onLogout} transport={transport} />
      <TopNav session={session} alone={alone} />
      <div style={{ flex: 1 }}>
        <Routes>
          {/* Canonical resource routes — collection + item, opaque ids */}
          <Route path="/profiles" element={isPriv ? <ProfilesCollectionPage /> : <Navigate to={ownProfileUrl} replace />} />
          <Route path="/profiles/:profileUuid" element={<ProfilePage session={session} alone={alone} settled={settled} />} />

          <Route path="/courses" element={<CoursesPage session={session} />} />
          <Route path="/courses/:courseId" element={<CourseDetailPage session={session} />} />
          {linkedChatEnabled && <Route path="/linked-courses/:placement/:selection/chat" element={
            !settled || transport === 'probing' ? <AskingBridge /> :
              !alone && standing === 'taken' && transport === 'bridge' ? <LinkedCourseChatPanel session={session} /> : <NotFound />
          } />}

          {isPriv && <Route path="/policies" element={<PoliciesPage />} />}
          {isPriv && <Route path="/policies/:policyId" element={<PoliciesPage />} />}
          {isPriv && <Route path="/groups" element={<GroupsPage />} />}
          {isPriv && <Route path="/groups/:groupId" element={<GroupsPage />} />}
          {isPriv && <Route path="/audit-records" element={<AuditPage />} />}
          {isPriv && <Route path="/audit-records/:recordId" element={<AuditPage />} />}
          {isPriv && <Route path="/coverage" element={<CoveragePage session={session} />} />}
          {isPriv && <Route path="/integrations" element={<IntegrationsPage />} />}
          {isPriv && <Route path="/integrations/:integrationId" element={<IntegrationsPage />} />}
          {isPriv && <Route path="/statements" element={<StatementsPage session={session} />} />}
          {isPriv && <Route path="/statements/:statementSub" element={<StatementsPage session={session} />} />}
          {isPriv && <Route path="/lrs-config" element={<StatementsPage session={session} />} />}
          {isPriv && <Route path="/reports" element={<ReportsPage session={session} />} />}
          {isPriv && <Route path="/agent-performance" element={<AgentPerformancePage session={session} />} />}
          {isPriv && <Route path="/content" element={<ContentPage session={session} />} />}
          <Route path="/learn" element={<LearnPage session={session} />} />
          {protectedCitationOrigin() && <Route path={citationRoute} element={
            !settled || transport === 'probing' ? <AskingBridge /> :
              !alone && standing === 'taken' && transport === 'bridge'
                ? <ProtectedCitation key={citationLocationKey} session={session} transport={transport} /> : <NotFound />
          } />}
          <Route path="/learn/:hash" element={<PlayPage session={session} />} />
          <Route path="/author" element={<AuthorPage session={session} />} />
          <Route path="/author/:hash" element={<EfficacyPage session={session} />} />
          <Route path="/work" element={<WorkPage session={session} />} />
          <Route path="/my-activity" element={<MyActivityPage session={session} alone={alone} settled={settled} />} />
          <Route path="/my-forwarding" element={<MyForwardingPage session={session} />} />
          <Route path="/demo-suite" element={<DemoSuitePage />} />

          {/* Convenience redirects — `/me` and `/profile` resolve to the
              caller's canonical profile item URL. They're not resources
              in their own right per Amundsen §5; just rel="self" shortcuts. */}
          <Route path="/login" element={<Navigate to={landing} replace />} />
          <Route path="/me" element={<Navigate to={landing} replace />} />
          <Route path="/profile" element={<Navigate to={landing} replace />} />

          {/* Legacy redirects */}
          <Route path="/learner" element={<Navigate to={landing} replace />} />
          <Route path="/learner/courses/:courseId" element={<RedirectCourse />} />
          <Route path="/users" element={<Navigate to="/profiles" replace />} />
          <Route path="/users/u-:rest" element={<LegacyUserRedirect />} />
          <Route path="/users/:legacyId" element={<LegacyUserRedirect />} />
          <Route path="/audit" element={<Navigate to="/audit-records" replace />} />
          <Route path="/audit/:legacyId" element={<RedirectAudit />} />
          <Route path="/admin" element={<Navigate to="/courses" replace />} />
          <Route path="/admin/catalog" element={<Navigate to="/courses" replace />} />
          <Route path="/admin/policies" element={<Navigate to="/policies" replace />} />
          <Route path="/admin/coverage" element={<Navigate to="/coverage" replace />} />
          <Route path="/admin/access" element={<Navigate to="/groups" replace />} />
          <Route path="/admin/integrations" element={<Navigate to="/integrations" replace />} />
          <Route path="/admin/audit" element={<Navigate to="/audit-records" replace />} />
          <Route path="/admin/lrs/statements" element={<Navigate to="/statements" replace />} />
          <Route path="/admin/lrs/aggregates" element={<Navigate to="/statements/aggregates" replace />} />
          <Route path="/admin/lrs/conformance" element={<Navigate to="/statements/conformance" replace />} />
          <Route path="/admin/lrs/config" element={<Navigate to="/lrs-config" replace />} />
          <Route path="/admin/:any" element={<Navigate to="/courses" replace />} />
          <Route path="/admin/lrs/:any" element={<Navigate to="/statements" replace />} />

          <Route path="/" element={settled ? <Navigate to={home} replace /> : <AskingBridge />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>
      <Footer session={session} transport={transport} />
    </div>
  );
}

/** While the bridge is asked whether it takes the session's token, before anything is read with it. */
function AskingBridge() {
  return (
    <div style={{ maxWidth: 720, margin: '40px auto', padding: 20 }}>
      <Card title="Signing you in"><div style={{ color: 'var(--text-dim)' }}>Asking the bridge whether it takes this session…</div></Card>
    </div>
  );
}

// ── Top navigation ──────────────────────────────────────────────────

function TopNav({ session, alone }: { session: FoxxiSession; alone: SignsAloneBecause | null }) {
  const isAdmin = session.role === 'admin';
  const isLe = session.audienceTags?.includes('learning-engineering');
  const isPriv = isAdmin || isLe;
  const ownProfileUrl = `/profiles/${userIdToUuid(session.userId)}`;
  const location = useLocation();
  const active = (path: string) =>
    location.pathname === path
    || (path !== '/' && location.pathname.startsWith(path + '/'))
    || (path === ownProfileUrl && (location.pathname === '/me' || location.pathname === '/profile'));
  const NavLink = ({ to, label }: { to: string; label: string }) => (
    <a href={to}
      onClick={e => { e.preventDefault(); history.pushState({}, '', to); window.dispatchEvent(new PopStateEvent('popstate')); }}
      style={{
        padding: '6px 12px', borderRadius: 4,
        background: active(to) ? 'var(--accent)' : 'transparent',
        color: active(to) ? 'white' : 'var(--text)',
        fontSize: 13, fontWeight: 500, textDecoration: 'none',
      }}>{label}</a>
  );
  return (
    <nav style={{
      padding: '8px 24px', background: 'var(--panel)',
      borderBottom: '1px solid var(--border)',
      display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap',
      position: 'sticky', top: 65, zIndex: 40,
    }}>
      {!alone && <NavLink to={ownProfileUrl} label="My profile" />}
      <NavLink to="/courses" label="Courses" />
      <NavLink to="/learn" label="Learn" />
      <NavLink to="/author" label="Author" />
      <NavLink to="/work" label="Work" />
      {!alone && <NavLink to="/my-activity" label="My activity" />}
      <NavLink to="/my-forwarding" label="My forwarding" />
      <NavLink to="/demo-suite" label="Demo suite" />
      {isPriv && <span style={{ width: 12 }} />}
      {isPriv && <NavLink to="/profiles" label="Profiles" />}
      {isPriv && <NavLink to="/policies" label="Policies" />}
      {isPriv && <NavLink to="/groups" label="Groups" />}
      {isPriv && <NavLink to="/audit-records" label="Audit records" />}
      {isPriv && <NavLink to="/coverage" label="Coverage" />}
      {isPriv && <NavLink to="/content" label="Content" />}
      {isPriv && <NavLink to="/integrations" label="Integrations" />}
      {isPriv && <NavLink to="/statements" label="xAPI / LRS" />}
      {isPriv && <NavLink to="/reports" label="Reports" />}
      {isPriv && <NavLink to="/agent-performance" label="Agent performance" />}
    </nav>
  );
}

// ── Pages ───────────────────────────────────────────────────────────

function ProfilePage({ session, alone, settled }: { session: FoxxiSession; alone: SignsAloneBecause | null; settled: boolean }) {
  const { profileUuid } = useParams();
  const targetUserId = profileUuid ? uuidToUserId(profileUuid) : null;
  // Future: if targetUserId !== session.userId AND caller isn't admin/LE,
  // show a 403. For now render LearnerShell with the signed-in identity
  // (it only shows the caller's own enrollments anyway).
  void targetUserId;
  if (alone) return <SignsOnlyNotice what="Your profile and learner record" because={alone} />;
  if (!settled) return <AskingBridge />;
  return <LearnerShell session={session} />;
}

/**
 * For a session that acts through signed requests alone: the page it asked for reads with the
 * session token, and either no directory knows this wallet or key, or this bridge does not take the
 * demo roster's tokens (auth/token-standing.ts).
 */
function SignsOnlyNotice({ what, because }: { what: string; because: SignsAloneBecause }) {
  // Moved within the app, never by reloading the page: a pasted key lives in memory only, and a
  // reload would sign its session out.
  const navigate = useNavigate();
  const go = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(to); };
  return (
    <div style={{ maxWidth: 720, margin: '40px auto', padding: 20 }}>
      <Card title={because === 'token-refused' ? 'Not on this bridge for the demo roster' : 'Not for a wallet or a key signed in here'}>
        <div style={{ color: 'var(--text-dim)' }}>
          {because === 'token-refused'
            ? <>{what} are read with a session token, and this bridge does not take the demo roster's: a roster identity's wallet is derived from a public seed, so anyone could sign as it, and its token proves nothing here.</>
            : <>{what} are read with a session token this tenant's directory issues, and no directory knows the wallet or key you signed in with.</>}
          {' '}What you do here is signed as you: <a href="/learn" onClick={go('/learn')}>Learn</a>,{' '}
          <a href="/author" onClick={go('/author')}>Author</a>, <a href="/work" onClick={go('/work')}>Work</a> and{' '}
          <a href="/my-forwarding" onClick={go('/my-forwarding')}>My forwarding</a>.
        </div>
      </Card>
    </div>
  );
}

function ProfilesCollectionPage() {
  // Future: list all profiles in the tenant (admin/LE only). The AccessTab
  // currently covers this conceptually but is keyed on /groups; we'll add a
  // dedicated profiles table here next.
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><AccessTab /></div>;
}

function CoursesPage({ session }: { session: FoxxiSession }) {
  void session;
  return (
    <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20, display: 'grid', gap: 18 }}>
      <CatalogTab />
      <AgentCoursesCard session={session} />
    </div>
  );
}

function CourseDetailPage({ session }: { session: FoxxiSession }) {
  // The :courseId param is now an opaque UUID. LearnerShell resolves it
  // back to the underlying slug for getCourseContent lookups.
  return <LearnerShell session={session} />;
}

function RedirectCourse() {
  // Legacy /learner/courses/<slug> → /courses/<opaque>
  const { courseId } = useParams();
  if (!courseId) return <Navigate to="/courses" replace />;
  // courseId here is the legacy slug; map to opaque
  return <Navigate to={`/courses/${courseSlugToOpaque(courseId)}`} replace />;
}

function RedirectAudit() {
  const { legacyId } = useParams();
  return <Navigate to={legacyId ? `/audit-records/${legacyId}` : '/audit-records'} replace />;
}

function LegacyUserRedirect() {
  // Old /users/u-joshua → /profiles/<their-uuid>. Best-effort: if the
  // path matches a known slug, resolve to opaque; otherwise drop to
  // the /profiles collection.
  const params = useParams();
  const legacySlug = params.legacyId
    ?? (params.rest ? `u-${params.rest}` : null);
  if (!legacySlug) return <Navigate to="/profiles" replace />;
  return <Navigate to={`/profiles/${userIdToUuid(legacySlug)}`} replace />;
}

function PoliciesPage() {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><PoliciesTab /></div>;
}
function GroupsPage() {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><AccessTab /></div>;
}
function AuditPage() {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><AuditTab /></div>;
}
function CoveragePage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><CoverageTab tenantPodUrl={session.tenantPodUrl} /></div>;
}
function IntegrationsPage() {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><IntegrationsTab /></div>;
}
function StatementsPage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><LrsAdminPanel bearer={session.bearerToken} isAdmin={session.role === 'admin'} /></div>;
}
function ContentPage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><LmsContentPanel session={session} /></div>;
}
function ReportsPage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><ReportsPanel bearer={session.bearerToken} /></div>;
}
function LearnPage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 900, margin: '24px auto', padding: 20 }}><LearnPanel session={session} /></div>;
}
function PlayPage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 900, margin: '24px auto', padding: 20 }}><CompositionPlayer session={session} /></div>;
}
function AuthorPage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 980, margin: '24px auto', padding: 20 }}><AuthorPanel session={session} /></div>;
}
function WorkPage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 900, margin: '24px auto', padding: 20 }}><WorkPanel session={session} /></div>;
}
function EfficacyPage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 980, margin: '24px auto', padding: 20 }}><EfficacyPanel session={session} /></div>;
}
function MyActivityPage({ session, alone, settled }: { session: FoxxiSession; alone: SignsAloneBecause | null; settled: boolean }) {
  if (alone) return <SignsOnlyNotice what="Your activity and its statements" because={alone} />;
  if (!settled) return <AskingBridge />;
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><MyActivityPanel session={session} /></div>;
}
function MyForwardingPage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><MyForwardingPanel session={session} /></div>;
}
function AgentPerformancePage({ session }: { session: FoxxiSession }) {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><AgentPerformancePanel session={session} /></div>;
}
function DemoSuitePage() {
  return <div style={{ maxWidth: 1180, margin: '24px auto', padding: 20 }}><PerformanceDemoSuitePanel /></div>;
}

function NotFound() {
  return (
    <div style={{ maxWidth: 720, margin: '60px auto', padding: 20 }}>
      <Card title="Not found">
        <div style={{ color: 'var(--text-dim)' }}>
          The URL you're looking at doesn't map to any known resource. Jump back to <a href="/me">your profile</a>.
        </div>
      </Card>
    </div>
  );
}

function Footer({ session, transport }: { session: FoxxiSession; transport: 'bridge' | 'sample' | 'probing' }) {
  const meta = SAMPLE_ADMIN_PAYLOAD.meta;
  return (
    <footer style={{
      marginTop: 24, padding: '14px 20px',
      borderTop: '1px solid var(--border)',
      background: 'var(--panel)',
      fontSize: 11, color: 'var(--text-dim)',
      display: 'flex', flexWrap: 'wrap', gap: 14, justifyContent: 'space-between',
    }}>
      <div>
        Foxxi · Interego-grounded L&amp;D · tenant <strong>{meta.tenant}</strong>
        {' '}<code style={{ marginLeft: 6 }}>{meta.tenant_id}</code>
      </div>
      <div>
        signed in as <strong>{session.name}</strong> ({session.role})
      </div>
      <div>
        transport: <strong>{transport}</strong>
        {' '}· pod: <code style={{ wordBreak: 'break-all' }}>{meta.tenant_pod}</code>
      </div>
    </footer>
  );
}
