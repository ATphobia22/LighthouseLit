import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { api } from './lib/api';
import { supabase } from './lib/supabase';
import {
  Anchor,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  ExternalLink,
  HeartHandshake,
  Lightbulb,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';

type AuthUser = { userId: string; email?: string; name?: string | null };
function toAuthUser(user: { id: string; email?: string; user_metadata?: Record<string, unknown> }): AuthUser {
  const name = user.user_metadata?.full_name ?? user.user_metadata?.name;
  return { userId: user.id, email: user.email, name: typeof name === 'string' ? name : null };
}
type StateOption = {
  code: string;
  name: string;
  fips: string;
  packageStatus?: string;
};
type CountyOption = {
  geoid: string;
  name: string;
  countyFips?: string;
  stateFips?: string;
};
type PlaceOption = {
  geoid: string;
  name: string;
  type: string;
  countyFips?: string | null;
};
type Provider = {
  id: string;
  name: string;
  state?: string;
  city?: string;
  county?: string;
  website?: string | null;
  verification_status?: string;
  contact_status?: string;
  availability_status?: string;
  source_url?: string;
  services?: string[];
  distance_miles?: number | null;
};
type FundingItem = {
  id?: string;
  title?: string;
  agency?: string;
  source_url?: string;
  close_date?: string;
  eligibility_verified?: boolean;
  status?: string;
  evidence_label?: string;
  state?: string;
};
type Opportunity = {
  id: string;
  number?: string;
  title: string;
  agencyName?: string;
  agencyCode?: string;
  closeDate?: string;
  oppStatus?: string;
};
type PipelineItem = {
  id: string;
  title: string;
  status: 'watching' | 'preparing' | 'submitted' | 'closed';
  deadline: string | null;
  notes: string;
  updatedAt: string;
};
type Organization = { orgId: string; name: string; createdAt: string };
type GeoSelection = {
  state: string;
  county: string;
  subdivision: string;
  place: string;
  community: string;
};
type ApiResponse<T> = { data: T };

const STATE_OPTIONS: StateOption[] = [
  ['AL', 'Alabama', '01'],
  ['AK', 'Alaska', '02'],
  ['AZ', 'Arizona', '04'],
  ['AR', 'Arkansas', '05'],
  ['CA', 'California', '06'],
  ['CO', 'Colorado', '08'],
  ['CT', 'Connecticut', '09'],
  ['DE', 'Delaware', '10'],
  ['DC', 'District of Columbia', '11'],
  ['FL', 'Florida', '12'],
  ['GA', 'Georgia', '13'],
  ['HI', 'Hawaii', '15'],
  ['ID', 'Idaho', '16'],
  ['IL', 'Illinois', '17'],
  ['IN', 'Indiana', '18'],
  ['IA', 'Iowa', '19'],
  ['KS', 'Kansas', '20'],
  ['KY', 'Kentucky', '21'],
  ['LA', 'Louisiana', '22'],
  ['ME', 'Maine', '23'],
  ['MD', 'Maryland', '24'],
  ['MA', 'Massachusetts', '25'],
  ['MI', 'Michigan', '26'],
  ['MN', 'Minnesota', '27'],
  ['MS', 'Mississippi', '28'],
  ['MO', 'Missouri', '29'],
  ['MT', 'Montana', '30'],
  ['NE', 'Nebraska', '31'],
  ['NV', 'Nevada', '32'],
  ['NH', 'New Hampshire', '33'],
  ['NJ', 'New Jersey', '34'],
  ['NM', 'New Mexico', '35'],
  ['NY', 'New York', '36'],
  ['NC', 'North Carolina', '37'],
  ['ND', 'North Dakota', '38'],
  ['OH', 'Ohio', '39'],
  ['OK', 'Oklahoma', '40'],
  ['OR', 'Oregon', '41'],
  ['PA', 'Pennsylvania', '42'],
  ['RI', 'Rhode Island', '44'],
  ['SC', 'South Carolina', '45'],
  ['SD', 'South Dakota', '46'],
  ['TN', 'Tennessee', '47'],
  ['TX', 'Texas', '48'],
  ['UT', 'Utah', '49'],
  ['VT', 'Vermont', '50'],
  ['VA', 'Virginia', '51'],
  ['WA', 'Washington', '53'],
  ['WV', 'West Virginia', '54'],
  ['WI', 'Wisconsin', '55'],
  ['WY', 'Wyoming', '56'],
  ['PR', 'Puerto Rico', '72'],
].map(([code, name, fips]) => ({ code, name, fips }));

const NAV = [
  { id: 'home', label: 'Welcome', icon: Anchor },
  { id: 'help', label: 'Find Help', icon: HeartHandshake },
  { id: 'funding', label: 'Find Funding', icon: Sparkles },
  { id: 'explore', label: 'Explore Places', icon: Compass },
  { id: 'beacons', label: 'Community Beacons', icon: MapPin },
  { id: 'workspace', label: 'Agency Workspace', icon: Building2 },
  { id: 'academy', label: 'Lighthouse Academy', icon: BookOpen },
];

const AIM_TERMS: Record<string, string> = {
  food: 'food assistance community services',
  housing: 'affordable housing community development',
  shelter: 'homelessness housing shelter',
  health: 'community health',
  youth: 'youth education',
  work: 'workforce development',
  resilience: 'disaster resilience flood mitigation',
  facilities: 'community facilities',
  veterans: 'veterans services',
  utilities: 'energy assistance',
};
const PIPELINE_STATUSES: PipelineItem['status'][] = [
  'watching',
  'preparing',
  'submitted',
  'closed',
];

function readHash() {
  const hash = window.location.hash.replace(/^#\/?/, '');
  const [route, query = ''] = hash.split('?');
  const params = new URLSearchParams(query);
  const tab =
    NAV.some(item => item.id === route) || route === 'join' ? route : 'home';
  return {
    tab,
    selection: {
      state: params.get('state') || 'US',
      county: params.get('county') || '',
      subdivision: params.get('subdivision') || '',
      place: params.get('place') || '',
      community: params.get('community') || '',
    } as GeoSelection,
  };
}

function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [selection, setSelection] = useState<GeoSelection>({
    state: 'US',
    county: '',
    subdivision: '',
    place: '',
    community: '',
  });
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [statesMeta, setStatesMeta] = useState<Record<string, string>>({});
  const [stateIndexStatus, setStateIndexStatus] = useState('loading');
  const [pendingInvite, setPendingInvite] = useState('');
  const [joinMessage, setJoinMessage] = useState('');

  const stateOption = useMemo(
    () => STATE_OPTIONS.find(item => item.code === selection.state),
    [selection.state]
  );
  const placeLabel = useMemo(() => {
    const stateName =
      selection.state === 'US'
        ? 'United States'
        : stateOption?.name || selection.state;
    return [
      stateName,
      selection.county,
      selection.subdivision,
      selection.place ? 'Place: ' + selection.place : '',
      selection.community ? 'Community: ' + selection.community : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }, [selection, stateOption]);

  useEffect(() => {
    const initial = readHash();
    setActiveTab(initial.tab);
    setSelection(initial.selection);
    const inviteFromUrl = new URLSearchParams(window.location.search).get('invite') || new URLSearchParams(window.location.hash.split('?')[1] || '').get('token') || '';
    setPendingInvite(inviteFromUrl);
    let alive = true;
    let inviteAcceptanceStarted = false;
    const acceptPendingInvite = async (currentUser: AuthUser | null) => {
      if (!alive || !currentUser || !inviteFromUrl || inviteAcceptanceStarted) return;
      inviteAcceptanceStarted = true;
      try {
        await api.post('/api/agency/join', { code: inviteFromUrl });
        setPendingInvite('');
        setJoinMessage('Your agency invitation has been accepted.');
        setActiveTab('workspace');
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('invite');
        window.history.replaceState(null, '', cleanUrl.toString());
      } catch (err) {
        inviteAcceptanceStarted = false;
        setJoinMessage(err instanceof Error ? err.message : 'The invitation could not be accepted.');
      }
    };
    void supabase.auth.getUser().then(async ({ data, error }) => {
      if (!alive) return;
      if (error && error.name !== 'AuthSessionMissingError') setAuthError(error.message);
      else setAuthError('');
      const currentUser = data.user ? toAuthUser(data.user) : null;
      setUser(currentUser);
      setAuthReady(true);
      await acceptPendingInvite(currentUser);
    }).catch((err: unknown) => {
      if (!alive) return;
      setAuthError(err instanceof Error ? err.message : 'Sign-in status could not be restored.');
      setAuthReady(true);
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      const currentUser = session?.user ? toAuthUser(session.user) : null;
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser && inviteFromUrl) {
        window.setTimeout(() => { void acceptPendingInvite(currentUser); }, 0);
      }
    });
      if (!alive) return;
      if (error && error.name !== 'AuthSessionMissingError') setAuthError(error.message);
      else setAuthError('');
      const currentUser = data.user ? toAuthUser(data.user) : null;
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser && inviteFromUrl) {
        try {
          await api.post('/api/agency/join', { code: inviteFromUrl });
          setPendingInvite('');
          setJoinMessage('Your agency invitation has been accepted.');
          setActiveTab('workspace');
          const cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete('invite');
          window.history.replaceState(null, '', cleanUrl.toString());
        } catch (err) {
          setJoinMessage(err instanceof Error ? err.message : 'The invitation could not be accepted.');
        }
      }
    }).catch((err: unknown) => {
      if (!alive) return;
      setAuthError(err instanceof Error ? err.message : 'Sign-in status could not be restored.');
      setAuthReady(true);
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      const currentUser = session?.user ? toAuthUser(session.user) : null;
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser && inviteFromUrl) {
        window.setTimeout(() => { void acceptPendingInvite(currentUser); }, 0);
      }
    });
    const onHash = () => {
      const next = readHash();
      setActiveTab(next.tab);
      setSelection(next.selection);
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      alive = false;
      authListener.subscription.unsubscribe();
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  useEffect(() => {
    if (stateIndexStatus !== 'loading') return;
    let alive = true;
    void api
      .get('/api/national/states')
      .then((response: ApiResponse<Record<string, unknown>>) => {
        if (!alive) return;
        const payload = response.data;
        const items = Array.isArray(payload.items)
          ? payload.items
          : Array.isArray(payload.packages)
            ? payload.packages
            : [];
        const meta: Record<string, string> = {};
        for (const item of items) {
          if (!item || typeof item !== 'object') continue;
          const record = item as Record<string, unknown>;
          const code = String(
            record.code || record.state || record.state_code || ''
          ).toUpperCase();
          if (code) meta[code] = String(record.status || 'published package');
        }
        setStatesMeta(meta);
        setStateIndexStatus('ready');
      })
      .catch(() => {
        if (alive) setStateIndexStatus('fallback');
      });
    return () => {
      alive = false;
    };
  }, [stateIndexStatus]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (selection.state !== 'US') params.set('state', selection.state);
    if (selection.county) params.set('county', selection.county);
    if (selection.subdivision) params.set('subdivision', selection.subdivision);
    if (selection.place) params.set('place', selection.place);
    if (selection.community) params.set('community', selection.community);
    const query = params.toString();
    const next = '#/' + activeTab + (query ? '?' + query : '');
    if (window.location.hash !== next)
      window.history.replaceState(null, '', next);
  }, [activeTab, selection]);

  async function signIn() {
    setAuthError('');
    try {
      const email = window.prompt('Enter your agency email address to receive a secure sign-in link.')?.trim();
      if (!email) return;
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin + window.location.pathname + window.location.search + window.location.hash } });
      if (error) throw error;
      setNotice('A secure sign-in link has been sent to your email.');
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Sign-in could not start. Please retry.'
      );
    }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    setUser(null);
    setNotice('You have signed out.');
    setActiveTab('home');
  }

  function navigate(tab: string) {
    setActiveTab(tab);
    setMobileMenu(false);
    window.history.replaceState(null, '', '#/' + tab);
  }

  function changeSelection(next: GeoSelection) {
    setSelection(next);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a
          className="brand"
          href="#/home"
          onClick={event => {
            event.preventDefault();
            navigate('home');
          }}
          aria-label="Lighthouse Lit home"
        >
          <span className="brand-mark">
            <Anchor size={22} />
          </span>
          <span>
            <strong>Lighthouse Lit</strong>
            <small>God First · Love · Mercy · Amazing Grace</small>
          </span>
        </a>
        <button
          className="mobile-toggle"
          type="button"
          onClick={() => setMobileMenu(!mobileMenu)}
          aria-expanded={mobileMenu}
          aria-label="Toggle navigation"
        >
          {mobileMenu ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav
          className={'main-nav' + (mobileMenu ? ' open' : '')}
          aria-label="Main navigation"
        >
          {NAV.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={
                  activeTab === item.id ? 'nav-link active' : 'nav-link'
                }
                onClick={() => navigate(item.id)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="account-slot">
          {authReady && user ? (
            <>
              <span className="user-chip">
                {user.name || user.email || 'Signed in'}
              </span>
              <button className="quiet small" type="button" onClick={signOut}>
                Sign out
              </button>
            </>
          ) : authReady ? (
            <button className="quiet small" type="button" onClick={signIn}>
              Agency sign in
            </button>
          ) : (
            <span className="muted small">Restoring sign-in…</span>
          )}
        </div>
      </header>

      <div className="place-strip">
        <span className="place-strip-label">
          <MapPin size={15} /> Current place
        </span>
        <span className="place-strip-value">{placeLabel}</span>
        <button
          type="button"
          className="text-link"
          onClick={() => navigate('explore')}
        >
          Change place <ArrowRight size={14} />
        </button>
      </div>

      <main className="main-content">
        {notice ? (
          <div className="notice" role="status">
            <CheckCircle2 size={17} />
            {notice}
            <button
              type="button"
              onClick={() => setNotice('')}
              aria-label="Dismiss notice"
            >
              <X size={15} />
            </button>
          </div>
        ) : null}
        {joinMessage ? (
          <div className="notice" role="status">
            <CheckCircle2 size={17} />
            {joinMessage}
            <button
              type="button"
              onClick={() => setJoinMessage('')}
              aria-label="Dismiss notice"
            >
              <X size={15} />
            </button>
          </div>
        ) : null}
        {authError ? (
          <div className="alert" role="alert">
            {authError}
          </div>
        ) : null}
        {activeTab === 'home' ? (
          <Home navigate={navigate} placeLabel={placeLabel} />
        ) : null}
        {activeTab === 'explore' ? (
          <Explore
            selection={selection}
            onChange={changeSelection}
            statesMeta={statesMeta}
            stateIndexStatus={stateIndexStatus}
          />
        ) : null}
        {activeTab === 'funding' ? (
          <Funding stateCode={selection.state} county={selection.county} />
        ) : null}
        {activeTab === 'help' ? <Help stateCode={selection.state} /> : null}
        {activeTab === 'beacons' ? (
          <Beacons stateCode={selection.state} />
        ) : null}
        {activeTab === 'workspace' || activeTab === 'join' ? (
          <Workspace
            user={user}
            authReady={authReady}
            onSignIn={signIn}
            pendingInvite={pendingInvite}
          />
        ) : null}
        {activeTab === 'academy' ? <Academy /> : null}
        <footer className="footer">
          <p>
            <strong>One Nation. Every Community. Every Opportunity.</strong>
          </p>
          <p>God First. Love · Mercy · Amazing Grace.</p>
          <p className="small">Come as you are. All are welcome.</p>
        </footer>
      </main>
    </div>
  );
}

function Section({
  eyebrow,
  title,
  lede,
  children,
}: {
  eyebrow: string;
  title: string;
  lede?: string;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      {lede ? <p className="lede">{lede}</p> : null}
      <div className="section-body">{children}</div>
    </section>
  );
}

function Panel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={'panel ' + className}>{children}</section>;
}

function Home({
  navigate,
  placeLabel,
}: {
  navigate: (tab: string) => void;
  placeLabel: string;
}) {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow light">A light for every neighbor</p>
          <h1>The Lighthouse is lit.</h1>
          <p className="hero-lede">
            Find help. Find hope. Find your next step — in every state, county,
            township, city, and community.
          </p>
          <div className="hero-actions">
            <button
              className="primary"
              onClick={() => navigate('help')}
              type="button"
            >
              Find a helping hand <ArrowRight size={17} />
            </button>
            <button
              className="outline-light"
              onClick={() => navigate('explore')}
              type="button"
            >
              Explore my place
            </button>
          </div>
          <p className="hero-note">
            You matter. You are not judged by your circumstances. There is
            always room for another beginning.
          </p>
        </div>
        <div className="lighthouse-art" aria-hidden="true">
          <svg viewBox="0 0 360 340" role="img">
            <path
              d="M180 10 L180 55 M180 35 L70 90 L180 70 L290 90 Z"
              fill="#d5b56d"
              opacity=".75"
            />
            <path d="M160 90 L200 90 L216 190 L144 190 Z" fill="#e8d9b5" />
            <path d="M149 115 L211 115 L206 142 L154 142 Z" fill="#263b52" />
            <path d="M155 145 L205 145 L212 188 L148 188 Z" fill="#f2eadb" />
            <path d="M137 190 L223 190 L245 318 L115 318 Z" fill="#e9dfcd" />
            <path d="M145 218 L215 218 L221 256 L139 256 Z" fill="#1b344a" />
            <path d="M155 265 L205 265 L212 305 L148 305 Z" fill="#315f4d" />
            <path
              d="M60 100 L140 132 L132 146 L44 118 Z M300 100 L220 132 L228 146 L316 118 Z"
              fill="#d5b56d"
              opacity=".38"
            />
            <circle cx="180" cy="129" r="11" fill="#d5b56d" />
            <path d="M110 318 H250 L266 332 H94 Z" fill="#d5b56d" />
          </svg>
          <span className="art-caption">A beacon, not a barrier.</span>
        </div>
      </section>
      <div className="door-grid">
        <button
          className="door-card"
          onClick={() => navigate('help')}
          type="button"
        >
          <span className="door-icon">
            <HeartHandshake />
          </span>
          <strong>Find Help</strong>
          <span>Food, shelter, care, and a next step without judgment.</span>
          <b>
            Open this door <ArrowRight size={15} />
          </b>
        </button>
        <button
          className="door-card"
          onClick={() => navigate('funding')}
          type="button"
        >
          <span className="door-icon">
            <Sparkles />
          </span>
          <strong>Find Funding</strong>
          <span>Read official notices and understand what to verify.</span>
          <b>
            Open this door <ArrowRight size={15} />
          </b>
        </button>
        <button
          className="door-card"
          onClick={() => navigate('beacons')}
          type="button"
        >
          <span className="door-icon">
            <Users />
          </span>
          <strong>Serve Your Community</strong>
          <span>Find trusted doors and offer your hands with care.</span>
          <b>
            Open this door <ArrowRight size={15} />
          </b>
        </button>
      </div>
      <section className="grace-band">
        <div>
          <span className="eyebrow">Love</span>
          <h2>You matter.</h2>
          <p>Every person deserves to be met with dignity.</p>
        </div>
        <div>
          <span className="eyebrow">Mercy</span>
          <h2>You are not judged.</h2>
          <p>Your circumstances do not define your worth.</p>
        </div>
        <div>
          <span className="eyebrow">Amazing Grace</span>
          <h2>There is room.</h2>
          <p>Every neighbor can begin again.</p>
        </div>
      </section>
      <Panel className="current-place-card">
        <div>
          <p className="eyebrow">Your place, held together</p>
          <h2>{placeLabel}</h2>
          <p className="muted">
            One geographic selection is carried into funding, assistance, and
            community discovery.
          </p>
        </div>
        <button
          className="quiet"
          type="button"
          onClick={() => navigate('explore')}
        >
          Choose a place <ArrowRight size={16} />
        </button>
      </Panel>
    </>
  );
}

function Explore({
  selection,
  onChange,
  statesMeta,
  stateIndexStatus,
}: {
  selection: GeoSelection;
  onChange: (next: GeoSelection) => void;
  statesMeta: Record<string, string>;
  stateIndexStatus: string;
}) {
  const [counties, setCounties] = useState<CountyOption[]>([]);
  const [countySource, setCountySource] = useState('');
  const [places, setPlaces] = useState<{
    subdivisions: PlaceOption[];
    incorporated: PlaceOption[];
    designated: PlaceOption[];
  }>({ subdivisions: [], incorporated: [], designated: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sourceNote, setSourceNote] = useState('');

  useEffect(() => {
    if (selection.state === 'US') {
      setCounties([]);
      setCountySource('');
      return;
    }
    let alive = true;
    setLoading(true);
    setError('');
    void api
      .get('/api/national/counties', { params: { state: selection.state } })
      .then(
        (
          response: ApiResponse<{
            items?: CountyOption[];
            source?: string;
            vintage?: string;
            warning?: string;
          }>
        ) => {
          if (!alive) return;
          setCounties(response.data.items || []);
          setCountySource(
            (response.data.source || 'U.S. Census Bureau TIGERweb') +
              (response.data.vintage ? ' · ' + response.data.vintage : '')
          );
          setSourceNote(response.data.warning || '');
        }
      )
      .catch((err: unknown) => {
        if (alive)
          setError(
            err instanceof Error
              ? err.message
              : 'County geography is unavailable.'
          );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selection.state]);

  useEffect(() => {
    if (!selection.county || selection.state === 'US') {
      setPlaces({ subdivisions: [], incorporated: [], designated: [] });
      return;
    }
    let alive = true;
    setLoading(true);
    setError('');
    void api
      .get('/api/national/places', {
        params: {
          state_fips: stateOptionFips(selection.state),
          county_geoid: selection.county,
        },
      })
      .then((response: ApiResponse<Record<string, unknown>>) => {
        if (!alive) return;
        setPlaces({
          subdivisions: Array.isArray(response.data.countySubdivisions)
            ? (response.data.countySubdivisions as PlaceOption[])
            : [],
          incorporated: Array.isArray(response.data.incorporatedPlaces)
            ? (response.data.incorporatedPlaces as PlaceOption[])
            : [],
          designated: Array.isArray(response.data.censusDesignatedPlaces)
            ? (response.data.censusDesignatedPlaces as PlaceOption[])
            : [],
        });
        setSourceNote(String(response.data.note || ''));
      })
      .catch((err: unknown) => {
        if (alive)
          setError(
            err instanceof Error
              ? err.message
              : 'County subdivisions and places are unavailable.'
          );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selection.county, selection.state]);

  const stateName =
    selection.state === 'US'
      ? 'United States'
      : STATE_OPTIONS.find(item => item.code === selection.state)?.name ||
        selection.state;
  return (
    <Section
      eyebrow="National Geographic Explorer"
      title="Walk the place. Don’t hunt a pin."
      lede="United States → state → county → county subdivision → place. Community names are locally defined, not invented from Census geography."
    >
      <Panel>
        <div className="field-grid">
          <label className="field">
            <span>State or jurisdiction</span>
            <select
              value={selection.state}
              onChange={event =>
                onChange({
                  state: event.target.value,
                  county: '',
                  subdivision: '',
                  place: '',
                  community: '',
                })
              }
            >
              <option value="US">United States</option>
              {STATE_OPTIONS.map(item => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>County or equivalent</span>
            <select
              value={selection.county}
              disabled={selection.state === 'US' || loading}
              onChange={event => {
                const county = counties.find(
                  item => item.geoid === event.target.value
                );
                onChange({
                  ...selection,
                  county: event.target.value,
                  subdivision: '',
                  place: '',
                  community: '',
                });
                if (!county) setError('Select a county from the Census list.');
              }}
            >
              <option value="">Choose a county</option>
              {counties.map(item => (
                <option key={item.geoid} value={item.geoid}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {countySource ? (
          <p className="source-line">County source: {countySource}</p>
        ) : null}
        {sourceNote ? <p className="source-line">{sourceNote}</p> : null}
        {selection.state !== 'US' && statesMeta[selection.state] ? (
          <p className="source-line">National state package: {statesMeta[selection.state]}</p>
        ) : null}
        {stateIndexStatus === 'fallback' ? (
          <p className="source-line">
            The national package index is unavailable; the 52-jurisdiction
            selector remains available as a reference list.
          </p>
        ) : null}
        {loading ? (
          <p className="status-line">
            <LoaderCircle className="spin" size={16} />
            Loading authoritative geography…
          </p>
        ) : null}
        {error ? (
          <p className="error-line" role="alert">
            {error}
          </p>
        ) : null}
        {selection.county ? (
          <div className="field-grid three">
            <label className="field">
              <span>Township / county subdivision</span>
              <select
                value={selection.subdivision}
                onChange={event =>
                  onChange({
                    ...selection,
                    subdivision: event.target.value,
                    place: '',
                  })
                }
              >
                <option value="">No subdivision selected</option>
                {places.subdivisions.map(item => (
                  <option key={item.geoid} value={item.geoid}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Incorporated place</span>
              <select
                value={selection.place}
                onChange={event =>
                  onChange({
                    ...selection,
                    place: event.target.value,
                    subdivision: '',
                  })
                }
              >
                <option value="">No place selected</option>
                {places.incorporated.map(item => (
                  <option key={item.geoid} value={item.geoid}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Census-designated place</span>
              <select
                value={selection.place}
                onChange={event =>
                  onChange({
                    ...selection,
                    place: event.target.value,
                    subdivision: '',
                  })
                }
              >
                <option value="">No CDP selected</option>
                {places.designated.map(item => (
                  <option key={item.geoid} value={item.geoid}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
        <label className="field community-field">
          <span>Community / neighborhood name (locally defined)</span>
          <input
            value={selection.community}
            maxLength={100}
            onChange={event =>
              onChange({ ...selection, community: event.target.value })
            }
            placeholder="Enter a locally recognized community name"
          />
        </label>
        <p className="source-line">
          Selected path: {stateName}
          {selection.county
            ? ' · ' +
              (counties.find(item => item.geoid === selection.county)?.name ||
                selection.county)
            : ''}
          {selection.subdivision
            ? ' · ' +
              (places.subdivisions.find(
                item => item.geoid === selection.subdivision
              )?.name || 'County subdivision')
            : ''}
          {selection.place ? ' · Place GEOID ' + selection.place : ''}
          {selection.community ? ' · ' + selection.community : ''}
        </p>
        <p className="small muted">
          TIGERweb service vintage: January 1, 2026. Some incorporated places
          cross county boundaries and are shown as statewide places, not falsely
          assigned to one county. Census does not define neighborhood or
          service-community boundaries.
        </p>
      </Panel>
      <div className="source-note">
        <ShieldCheck size={18} />
        <span>
          One selection travels with you. It scopes the national grant search
          and accompanies provider discovery; individual notices and services
          still determine their own eligible geography.
        </span>
      </div>
    </Section>
  );
}

function stateOptionFips(code: string) {
  return STATE_OPTIONS.find(item => item.code === code)?.fips || '';
}
function Funding({ stateCode, county }: { stateCode: string; county: string }) {
  const [aim, setAim] = useState('resilience');
  const [matrix, setMatrix] = useState<FundingItem[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [sourceState, setSourceState] = useState('idle');
  const [sourceError, setSourceError] = useState('');
  const [searched, setSearched] = useState(false);

  async function search() {
    setSourceState('loading');
    setSourceError('');
    setSearched(true);
    try {
      const response = await api.get('/api/national/funding', {
        params: { state: stateCode || 'US', q: AIM_TERMS[aim] },
      });
      const data = response.data as {
        matrix?: { status?: string; data?: { items?: FundingItem[]; records?: FundingItem[] } };
        grantsGov?: { items?: Opportunity[]; status?: string };
      };
      const matrixData = data.matrix?.data;
      setMatrix(
        Array.isArray(matrixData?.items)
          ? matrixData.items
          : Array.isArray(matrixData?.records)
            ? matrixData.records
            : []
      );
      setOpportunities(
        Array.isArray(data.grantsGov?.items) ? data.grantsGov.items : []
      );
      setSourceState('ready');
      if (
        data.matrix?.status === 'UNAVAILABLE' ||
        data.grantsGov?.status === 'UNAVAILABLE'
      ) {
        setSourceError(
          'One source is unavailable; the other source results remain available.'
        );
      }
    } catch (err) {
      setSourceState('unavailable');
      setSourceError(
        err instanceof Error
          ? err.message
          : 'Official funding sources are unavailable.'
      );
    }
  }

  return (
    <Section
      eyebrow="Grant Discovery Center"
      title="Read the notice before you chase it."
      lede="Guided discovery for households, nonprofits, faith communities, public agencies, and schools. A match is a research lead — never a promise of funding."
    >
      <Panel>
        <div className="field-grid">
          <label className="field">
            <span>What are you working toward?</span>
            <select value={aim} onChange={event => setAim(event.target.value)}>
              <option value="food">Food and essential needs</option>
              <option value="housing">Housing and community development</option>
              <option value="shelter">Shelter and homelessness</option>
              <option value="health">Community health</option>
              <option value="youth">Youth and education</option>
              <option value="work">Workforce development</option>
              <option value="resilience">
                Disaster resilience and flood mitigation
              </option>
              <option value="facilities">Community facilities</option>
              <option value="veterans">Veterans services</option>
              <option value="utilities">Energy and utilities</option>
            </select>
          </label>
          <div className="field">
            <span>Geographic scope</span>
            <p className="field-readonly">
              {stateCode === 'US' ? 'Federal / national' : stateCode}
              {county ? ' · County context: ' + county : ''}
            </p>
          </div>
        </div>
        <button
          className="primary"
          type="button"
          onClick={search}
          disabled={sourceState === 'loading'}
        >
          {sourceState === 'loading'
            ? 'Searching…'
            : 'Search official opportunities'}{' '}
          <Search size={16} />
        </button>
        <p className="small muted">
          The national matrix is a published research snapshot. Grants.gov is
          queried live. Neither source verifies your eligibility or the
          availability of funds.
        </p>
      </Panel>
      {sourceState === 'loading' ? (
        <p className="status-line">
          <LoaderCircle className="spin" size={16} />
          Connecting to official funding sources…
        </p>
      ) : null}
      {sourceError ? (
        <p className="error-line" role="status">
          {sourceError}
        </p>
      ) : null}
      {searched && sourceState === 'ready' ? (
        <div className="result-grid">
          <Panel>
            <p className="eyebrow">Live federal search</p>
            <h2>Grants.gov opportunities</h2>
            <p className="small muted">
              Current query · Eligibility not verified.
            </p>
            {opportunities.length ? (
              opportunities.map(item => (
                <article className="result-item" key={item.id}>
                  <p className="source-line">
                    {item.agencyName || item.agencyCode || 'Federal agency'} ·{' '}
                    {item.oppStatus || 'Status not supplied'}
                  </p>
                  <h3>{item.title}</h3>
                  <p className="small muted">
                    Opportunity {item.number || item.id} · Deadline{' '}
                    {item.closeDate || 'Not supplied — inspect the notice'}
                  </p>
                  <a
                    className="text-link"
                    href={
                      'https://www.grants.gov/search-results-detail/' +
                      encodeURIComponent(item.id)
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open official notice <ExternalLink size={14} />
                  </a>
                </article>
              ))
            ) : (
              <p className="muted">
                No live notices matched this phrase. Try a broader goal or open
                Grants.gov directly.
              </p>
            )}
            <a
              className="text-link"
              href="https://www.grants.gov/search-grants"
              target="_blank"
              rel="noreferrer"
            >
              Search all Grants.gov <ExternalLink size={14} />
            </a>
          </Panel>
          <Panel>
            <p className="eyebrow">National and state research</p>
            <h2>Published grant matrix</h2>
            <p className="small muted">
              Research snapshot · {stateCode === 'US' ? 'Federal' : stateCode}{' '}
              scope. County context is not a county-specific eligibility filter.
            </p>
            {matrix.length ? (
              matrix.slice(0, 16).map((item, index) => (
                <article
                  className="result-item"
                  key={item.id || item.source_url || index}
                >
                  <p className="source-line">
                    {item.agency || 'Agency not stated'} ·{' '}
                    {item.status || item.evidence_label || 'Source record'}
                  </p>
                  <h3>{item.title || 'Untitled source record'}</h3>
                  <p className="small muted">
                    Deadline {item.close_date || 'Not published'} · Eligibility
                    not verified.
                  </p>
                  {item.source_url ? (
                    <a
                      className="text-link"
                      href={item.source_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Read source <ExternalLink size={14} />
                    </a>
                  ) : null}
                </article>
              ))
            ) : (
              <p className="muted">
                No matching published records. A missing match is not a denial.
              </p>
            )}
          </Panel>
        </div>
      ) : null}
    </Section>
  );
}

function ProviderSearch({
  stateCode,
  title,
  lede,
}: {
  stateCode: string;
  title: string;
  lede: string;
}) {
  const [zip, setZip] = useState('');
  const [query, setQuery] = useState('');
  const [providers, setProviders] = useState<Provider[]>([]);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  async function search(event: FormEvent) {
    event.preventDefault();
    setStatus('loading');
    setError('');
    try {
      const response = await api.get('/api/national/providers', {
        params: { zip, state: stateCode === 'US' ? '' : stateCode, q: query },
      });
      const payload = response.data as { items?: Provider[] };
      setProviders(Array.isArray(payload.items) ? payload.items : []);
      setStatus('ready');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'The provider registry is unavailable.'
      );
      setStatus('unavailable');
    }
  }
  return (
    <Panel>
      <p className="eyebrow">Connected community registry</p>
      <h2>{title}</h2>
      <p className="muted">{lede}</p>
      <form className="field-grid" onSubmit={search}>
        <label className="field">
          <span>ZIP code</span>
          <input
            inputMode="numeric"
            autoComplete="postal-code"
            pattern="[0-9]{5}"
            maxLength={5}
            required
            value={zip}
            onChange={event =>
              setZip(event.target.value.replace(/\D/g, '').slice(0, 5))
            }
            placeholder="Five digits"
          />
        </label>
        <label className="field">
          <span>Need or organization</span>
          <input
            maxLength={120}
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Food, shelter, family support…"
          />
        </label>
        <button
          className="primary"
          type="submit"
          disabled={status === 'loading'}
        >
          {status === 'loading' ? 'Searching…' : 'Find local doors'}{' '}
          <Search size={16} />
        </button>
      </form>
      {status === 'loading' ? (
        <p className="status-line">
          <LoaderCircle className="spin" size={16} />
          Searching the national provider registry…
        </p>
      ) : null}
      {error ? (
        <p className="error-line" role="alert">
          {error}
        </p>
      ) : null}
      {status === 'ready' ? (
        providers.length ? (
          <div className="provider-list">
            {providers.map(provider => (
              <article className="provider-card" key={provider.id}>
                <p className="source-line">
                  {provider.verification_status || 'SOURCE_DATASET_MATCH'}
                </p>
                <h3>{provider.name}</h3>
                <p className="small muted">
                  {[provider.city, provider.county, provider.state]
                    .filter(Boolean)
                    .join(', ') || 'Location not independently confirmed'}
                </p>
                <p className="small">
                  Contact:{' '}
                  {provider.contact_status || 'NOT_INDEPENDENTLY_CONFIRMED'}
                </p>
                <p className="small">
                  Availability:{' '}
                  {provider.availability_status || 'UNKNOWN — confirm directly'}
                </p>
                {provider.website ? (
                  <a
                    className="text-link"
                    href={provider.website}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Visit provider website <ExternalLink size={14} />
                  </a>
                ) : null}
                {provider.source_url ? (
                  <a
                    className="text-link"
                    href={provider.source_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Read source record <ExternalLink size={14} />
                  </a>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <p className="muted">
            No provider matched this ZIP and search. Try a nearby ZIP or contact
            211. A missing record does not mean the community has no services.
          </p>
        )
      ) : null}
      <p className="small muted">
        Listings are discovery leads. Service availability, capacity,
        eligibility, hours, and contact details must be confirmed directly
        before relying on a referral.
      </p>
    </Panel>
  );
}

function Help({ stateCode }: { stateCode: string }) {
  return (
    <Section
      eyebrow="Find Help"
      title="A door for a person, not a project."
      lede="Start with the need and the place. No judgment, no public case file, and no promise that a listing has capacity today."
    >
      <div className="result-grid">
        <Panel>
          <p className="eyebrow">A human voice</p>
          <h2>Call 211</h2>
          <p>
            Local specialists can help identify food, housing, utility, health,
            and family services in your area.
          </p>
          <a
            className="primary inline"
            href="https://www.211.org/get-help"
            target="_blank"
            rel="noreferrer"
          >
            Find 211 in your area <ExternalLink size={15} />
          </a>
        </Panel>
        <Panel>
          <p className="eyebrow">Immediate safety</p>
          <h2>You deserve support now.</h2>
          <p>
            If someone is in immediate danger, call 911. For a mental-health or
            suicide crisis in the United States, call or text 988.
          </p>
          <a
            className="text-link"
            href="https://988lifeline.org/"
            target="_blank"
            rel="noreferrer"
          >
            988 Lifeline <ExternalLink size={14} />
          </a>
        </Panel>
      </div>
      <ProviderSearch
        stateCode={stateCode}
        title="Search nearby assistance providers"
        lede="Use a ZIP code to find directory leads from the national community-provider registry. The selected state is carried into the search."
      />
    </Section>
  );
}

function Beacons({ stateCode }: { stateCode: string }) {
  return (
    <Section
      eyebrow="Community Beacon Network"
      title="Names, trust words, and no scoreboard."
      lede="Churches, ministries, nonprofits, food banks, shelters, and volunteers are part of the light. A listing is a starting point, not a promise of service today."
    >
      <ProviderSearch
        stateCode={stateCode}
        title="Find a community beacon"
        lede="Search the national registry by ZIP and service. The source may identify a directory match; it does not certify present-day capacity or eligibility."
      />
      <div className="trust-grid">
        <Panel>
          <ShieldCheck />
          <h3>Independently reviewed</h3>
          <p>Use only when a documented human review has actually occurred.</p>
        </Panel>
        <Panel>
          <CheckCircle2 />
          <h3>Official source connected</h3>
          <p>
            A source record is connected; current service delivery still needs
            direct confirmation.
          </p>
        </Panel>
        <Panel>
          <MapPin />
          <h3>Location not independently confirmed</h3>
          <p>
            Do not treat a name or ZIP match as proof of an open physical
            location.
          </p>
        </Panel>
      </div>
    </Section>
  );
}

function Workspace({
  user,
  authReady,
  onSignIn,
  pendingInvite,
}: {
  user: AuthUser | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  pendingInvite: string;
}) {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteResult, setInviteResult] = useState('');
  const [items, setItems] = useState<PipelineItem[]>([]);
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<PipelineItem['status']>('watching');
  const [deadline, setDeadline] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [team, setTeam] = useState<{
    members?: Array<{
      name: string | null;
      email: string | null;
      role: string;
    }>;
  } | null>(null);

  async function loadOrganizations() {
    setLoading(true);
    setError('');
    try {
      const response = await api.get('/api/agency/organizations');
      const list = (response.data as { items?: Organization[] }).items || [];
      setOrganizations(list);
      const next = list.some(item => item.orgId === organizationId)
        ? organizationId
        : list[0]?.orgId || '';
      setOrganizationId(next);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Your account does not yet have an agency role.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function loadItems(orgId: string) {
    if (!orgId) {
      setItems([]);
      return;
    }
    try {
      const response = await api.get('/api/agency/workspace', {
        params: { orgId },
      });
      setItems((response.data as { items?: PipelineItem[] }).items || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'The private workspace could not be loaded.'
      );
    }
  }

  useEffect(() => {
    if (authReady && user) void loadOrganizations();
  }, [authReady, user?.userId]);

  useEffect(() => {
    if (organizationId) void loadItems(organizationId);
  }, [organizationId]);

  async function createOrganization(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await api.post('/api/agency/organizations', { name: organizationName });
      setOrganizationName('');
      await loadOrganizations();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Only the app owner can create an agency workspace.'
      );
    }
  }

  async function createPipelineItem(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await api.post('/api/agency/workspace', {
        orgId: organizationId,
        title,
        status,
        deadline: deadline || null,
        notes,
      });
      setTitle('');
      setNotes('');
      setDeadline('');
      await loadItems(organizationId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'The pipeline item could not be saved.'
      );
    }
  }

  async function updateStatus(
    item: PipelineItem,
    nextStatus: PipelineItem['status']
  ) {
    try {
      await api.put('/api/agency/workspace/' + encodeURIComponent(item.id), {
        orgId: organizationId,
        status: nextStatus,
      });
      await loadItems(organizationId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'The status could not be updated.'
      );
    }
  }

  async function inviteStaff(event: FormEvent) {
    event.preventDefault();
    setError('');
    setInviteResult('');
    try {
      const response = await api.post('/api/agency/invite', {
        orgId: organizationId,
        email: inviteEmail,
      });
      const result = response.data as {
        emailed: boolean;
        joinUrl?: string | null;
        message: string;
      };
      setInviteResult(
        result.message + (result.joinUrl ? ' ' + result.joinUrl : '')
      );
      setInviteEmail('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'The staff invitation could not be sent.'
      );
    }
  }

  async function loadTeam() {
    try {
      const response = await api.get('/api/agency/team', { params: { orgId: organizationId } });
      setTeam(
        response.data as {
          members?: Array<{
            name: string | null;
            email: string | null;
            role: string;
          }>;
        }
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Team access is restricted to administrators.'
      );
    }
  }

  if (!authReady)
    return (
      <Section
        eyebrow="Private agency workspace"
        title="Restoring your sign-in…"
        lede="Private records are not loaded until the identity session is restored."
      >
        <p className="status-line">
          <LoaderCircle className="spin" size={16} />
          Checking access…
        </p>
      </Section>
    );
  if (!user)
    return (
      <Section
        eyebrow="Private agency workspace"
        title="A secure place for the people doing the work."
        lede="Sign in to access organization workspaces. Agency data is private and role-scoped; public visitors never see pipeline records."
      >
        <Panel className="auth-panel">
          <LockKeyhole size={28} />
          <h2>Agency sign-in required</h2>
          <p>
            Staff access is granted by an agency owner or administrator. The
            public help and funding doors remain open without an account.
          </p>
          <button
            className="primary"
            onClick={() => void onSignIn()}
            type="button"
          >
            Sign in securely <ArrowRight size={16} />
          </button>
        </Panel>
        {pendingInvite ? (
          <p className="source-line">
            A staff invitation is waiting. Sign in with the invited email
            address to accept it.
          </p>
        ) : null}
      </Section>
    );

  return (
    <Section
      eyebrow="Private agency workspace"
      title="Prepare the work. Protect the people."
      lede="A private grant pipeline for authorized staff. Keep notes about the work and deadlines — never beneficiary case files, health records, or personal identifiers."
    >
      <div className="source-note">
        <LockKeyhole size={18} />
        <span>
          Access is enforced by Supabase Auth and server-side organization
          membership checks. A role shown in this interface is never trusted
          by the backend.
        </span>
      </div>
      {error ? (
        <p className="error-line" role="alert">
          {error}
        </p>
      ) : null}
      {inviteResult ? (
        <p className="notice" role="status">
          {inviteResult}
        </p>
      ) : null}
      <Panel>
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Your organizations</p>
            <h2>Agency workspaces</h2>
          </div>
          <button
            className="quiet small"
            type="button"
            onClick={() => void loadOrganizations()}
          >
            Refresh
          </button>
        </div>
        {loading ? <p className="status-line"><LoaderCircle className="spin" size={16}/>Loading authorized organizations…</p> : null}
      {organizations.length ? (
          <label className="field">
            <span>Organization</span>
            <select
              value={organizationId}
              onChange={event => setOrganizationId(event.target.value)}
            >
              {organizations.map(item => (
                <option key={item.orgId} value={item.orgId}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="muted">
            No organization is assigned to this account yet. An owner can create
            a workspace; an administrator can invite staff into an existing
            organization.
          </p>
        )}
        <form className="field-grid" onSubmit={createOrganization}>
          <label className="field">
            <span>Create organization (owner only)</span>
            <input
              value={organizationName}
              onChange={event => setOrganizationName(event.target.value)}
              minLength={3}
              maxLength={120}
              required
              placeholder="Agency or organization name"
            />
          </label>
          <button className="quiet" type="submit">
            Create organization
          </button>
        </form>
      </Panel>
      {organizationId ? (
        <>
          <Panel>
            <p className="eyebrow">Grant development pipeline</p>
            <h2>Keep the next step visible</h2>
            <form className="stack-form" onSubmit={createPipelineItem}>
              <label className="field">
                <span>Opportunity or work item</span>
                <input
                  value={title}
                  onChange={event => setTitle(event.target.value)}
                  minLength={3}
                  maxLength={120}
                  required
                  placeholder="Community resilience application"
                />
              </label>
              <div className="field-grid">
                <label className="field">
                  <span>Stage</span>
                  <select
                    value={status}
                    onChange={event =>
                      setStatus(event.target.value as PipelineItem['status'])
                    }
                  >
                    {PIPELINE_STATUSES.map(item => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Deadline</span>
                  <input
                    type="date"
                    value={deadline}
                    onChange={event => setDeadline(event.target.value)}
                  />
                </label>
              </div>
              <label className="field">
                <span>Coordination note (no beneficiary details)</span>
                <textarea
                  rows={3}
                  maxLength={1600}
                  value={notes}
                  onChange={event => setNotes(event.target.value)}
                  placeholder="Source to verify, partner meeting, next document to prepare…"
                />
              </label>
              <button className="primary" type="submit">
                Add to private pipeline <ArrowRight size={16} />
              </button>
            </form>
            <div className="pipeline-list">
              {items.length ? (
                items.map(item => (
                  <article className="pipeline-item" key={item.id}>
                    <div>
                      <p className="eyebrow">
                        {item.status}{' '}
                        {item.deadline ? '· Due ' + item.deadline : ''}
                      </p>
                      <h3>{item.title}</h3>
                      {item.notes ? (
                        <p className="small muted">{item.notes}</p>
                      ) : null}
                    </div>
                    <label className="field compact">
                      <span>Update stage</span>
                      <select
                        value={item.status}
                        onChange={event =>
                          void updateStatus(
                            item,
                            event.target.value as PipelineItem['status']
                          )
                        }
                      >
                        {PIPELINE_STATUSES.map(value => (
                          <option key={value} value={value}>
                            {value}
                          </option>
                        ))}
                      </select>
                    </label>
                  </article>
                ))
              ) : (
                <p className="muted">
                  Your private pipeline is ready for the first work item.
                </p>
              )}
            </div>
          </Panel>
          <Panel>
            <p className="eyebrow">Agency collaboration</p>
            <h2>Invite an authorized colleague</h2>
            <form className="field-grid" onSubmit={inviteStaff}>
              <label className="field">
                <span>Staff email</span>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={event => setInviteEmail(event.target.value)}
                  required
                  placeholder="colleague@agency.gov"
                />
              </label>
              <button className="quiet" type="submit">
                Invite staff
              </button>
            </form>
            <p className="small muted">
              The platform emails a secure invitation. The new staff member
              receives access only to this organization.
            </p>
            <button
              className="text-link"
              type="button"
              onClick={() => void loadTeam()}
            >
              View authorized team <ArrowRight size={14} />
            </button>
            {team?.members ? (
              <ul className="team-list">
                {team.members.map(member => (
                  <li key={member.email || member.name}>
                    {member.name || member.email || 'Authorized staff'}{' '}
                    <span className="small muted">{member.role}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>
        </>
      ) : null}
      <Panel className="safety-panel">
        <h2>Keep the workspace appropriate</h2>
        <p>
          Do not store applicant Social Security numbers, household names,
          medical information, case histories, immigration details, or private
          referral narratives. This workspace is for grant-development
          coordination, not case management.
        </p>
      </Panel>
    </Section>
  );
}

function Academy() {
  return (
    <Section
      eyebrow="Lighthouse Academy"
      title="Plain language. A steady next step."
      lede="A grant notice can feel like a locked door. Learn the words before you decide whether to walk through."
    >
      <div className="academy-grid">
        <Panel>
          <BookOpen />
          <h2>What is a grant?</h2>
          <p>
            Funding awarded for a defined public or charitable purpose. The
            notice explains who may apply, what costs are allowed, and how
            decisions are made.
          </p>
        </Panel>
        <Panel>
          <ShieldCheck />
          <h2>What is eligibility?</h2>
          <p>
            The rules that determine whether an applicant may submit. A search
            result cannot decide eligibility for you.
          </p>
        </Panel>
        <Panel>
          <Lightbulb />
          <h2>What is a match?</h2>
          <p>
            Some programs require the applicant to contribute funds or other
            documented resources. Read the current notice carefully.
          </p>
        </Panel>
        <Panel>
          <Users />
          <h2>What is a fiscal sponsor?</h2>
          <p>
            An eligible nonprofit may sometimes apply on behalf of a community
            project. The program must allow it and the agreement must be clear.
          </p>
        </Panel>
        <Panel>
          <Compass />
          <h2>What is a county subdivision?</h2>
          <p>
            A Census statistical or governmental geography. Its name does not
            automatically define service coverage or municipal authority.
          </p>
        </Panel>
        <Panel>
          <HeartHandshake />
          <h2>What is a Beacon?</h2>
          <p>
            A public-facing lead to a community organization. A Beacon is not
            proof that a service is open or that a person qualifies.
          </p>
        </Panel>
      </div>
    </Section>
  );
}

export default App;
