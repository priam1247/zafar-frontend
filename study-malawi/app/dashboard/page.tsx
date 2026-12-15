'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  GraduationCap,
  KeyRound,
  LogOut,
  NotebookPen,
  School,
  Search,
} from 'lucide-react';
import { Logo } from '../_ui';
import {
  FEATURED,
  ITEMS,
  KIND_LABEL,
  PRIM_SUBJECT_COUNT,
  SEC_SUBJECT_COUNT,
} from './_data';
import type { Item, Kind, Level } from './_data';

type Tab = 'secondary' | 'primary';
type KindFilter = Kind | 'all';
type LevelFilter = 'all' | 'msce' | 'jce';
type Screen = 'landing' | 'browse';

const ALL_KINDS: KindFilter[] = ['all', 'book', 'notes', 'paper', 'key'];
const ALL_LEVELS: LevelFilter[] = ['all', 'msce', 'jce'];

function matches(item: Item, tab: Tab, kind: KindFilter, level: LevelFilter, q: string): boolean {
  if (tab === 'secondary' && item.level === 'primary') return false;
  if (tab === 'primary' && item.level !== 'primary') return false;
  if (kind !== 'all' && item.kind !== kind) return false;
  if (tab === 'secondary' && level !== 'all') {
    if (item.level !== level && item.level !== 'both') return false;
  }
  if (q) {
    const hay = `${item.title} ${item.subject} ${KIND_LABEL[item.kind]} ${item.level}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function searchAll(item: Item, q: string): boolean {
  const hay = `${item.title} ${item.subject} ${KIND_LABEL[item.kind]} ${item.level}`.toLowerCase();
  return hay.includes(q);
}

const KIND_ICON: Record<Kind, typeof BookOpen> = {
  book: BookOpen,
  notes: NotebookPen,
  paper: FileText,
  key: KeyRound,
};

const QUICK_KINDS: Kind[] = ['book', 'notes', 'paper', 'key'];

function tabOf(level: Level): Tab {
  return level === 'primary' ? 'primary' : 'secondary';
}

function Tile({ item, onOpen }: { item: Item; onOpen: (it: Item) => void }) {
  return (
    <figure className="tile">
      <button type="button" className="tile-hit" onClick={() => onOpen(item)} aria-label={item.title}>
        <span className="tile-img">
          <img src={item.thumb} alt={item.title} loading="lazy" />
        </span>
      </button>
      <figcaption>{item.title}</figcaption>
    </figure>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>('landing');
  const [tab, setTab] = useState<Tab>('secondary');
  const [kind, setKind] = useState<KindFilter>('all');
  const [level, setLevel] = useState<LevelFilter>('all');
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [today, setToday] = useState('');

  // Session guard: no token -> back to sign-in.
  useEffect(() => {
    const token = localStorage.getItem('sm_token');
    if (!token) {
      router.replace('/');
      return;
    }
    let live = true;
    fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('expired'))))
      .then((d: { ok: boolean }) => {
        if (live && d.ok) setReady(true);
        else if (live) router.replace('/');
      })
      .catch(() => {
        if (live) router.replace('/');
      });

    const email = localStorage.getItem('sm_email') ?? '';
    const raw = email.split('@')[0].replace(/[^a-zA-Z]+/g, ' ').trim();
    const first = raw.split(' ')[0] ?? '';
    setName(first ? `${first[0].toUpperCase()}${first.slice(1).toLowerCase()}` : '');
    setToday(
      new Date().toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
    );
    return () => {
      live = false;
    };
  }, [router]);

  async function signOut() {
    try {
      const token = localStorage.getItem('sm_token');
      if (token) {
        await fetch('/api/auth/sign-out', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
      }
    } catch {
      /* clearing local state below is enough for the preview */
    } finally {
      localStorage.removeItem('sm_token');
      localStorage.removeItem('sm_email');
      router.replace('/');
    }
  }

  const query = q.trim().toLowerCase();

  const hits = useMemo(
    () => (query ? ITEMS.filter((it) => searchAll(it, query)) : []),
    [query],
  );

  const visible = useMemo(
    () =>
      screen === 'browse'
        ? ITEMS.filter((it) => matches(it, tab, kind, level, query))
        : [],
    [screen, tab, kind, level, query],
  );

  function goBrowse(nextTab: Tab, nextKind: KindFilter) {
    setTab(nextTab);
    setKind(nextKind);
    setLevel('all');
    setQ('');
    setScreen('browse');
  }

  function goLanding() {
    setQ('');
    setScreen('landing');
  }

  if (!ready) return null;

  const head = (
    <header className="dash-top">
      <div className="dash-head">
        {screen === 'browse' && (
          <button type="button" className="icon-btn" onClick={goLanding} aria-label="Back">
            <ArrowLeft size={20} strokeWidth={1.9} aria-hidden="true" />
          </button>
        )}
        <div className="brand">
          <Logo size={22} />
          Study Malawi
        </div>
      </div>
      <button type="button" className="icon-btn dash-exit" onClick={signOut} aria-label="Sign out">
        <LogOut size={20} strokeWidth={1.9} aria-hidden="true" />
      </button>
    </header>
  );

  const search = (
    <div className="dash-search">
      <Search size={18} strokeWidth={1.9} aria-hidden="true" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search"
        aria-label="Search materials"
        enterKeyHint="search"
      />
    </div>
  );

  if (screen === 'browse') {
    return (
      <main className="dash">
        {head}
        {search}
        <div className="dash-tabs" role="tablist" aria-label="School category">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'secondary'}
            className={tab === 'secondary' ? 'on' : ''}
            onClick={() => {
              setTab('secondary');
              setLevel('all');
            }}
          >
            Secondary school
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'primary'}
            className={tab === 'primary' ? 'on' : ''}
            onClick={() => setTab('primary')}
          >
            Primary school
          </button>
        </div>

        <div className="chip-row" role="group" aria-label="Material type">
          {ALL_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className={`chip ${kind === k ? 'on' : ''}`}
              onClick={() => setKind(k)}
            >
              {k === 'all' ? 'All' : KIND_LABEL[k as Kind]}
            </button>
          ))}
        </div>

        {tab === 'secondary' && (
          <div className="chip-row level-row" role="group" aria-label="Level">
            {ALL_LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                className={`chip chip-sm ${level === l ? 'on' : ''}`}
                onClick={() => setLevel(l)}
              >
                {l === 'all' ? 'All levels' : l.toUpperCase()}
              </button>
            ))}
          </div>
        )}

        {visible.length ? (
          <div className="dash-grid">
            {visible.map((it) => (
              <Tile key={it.id} item={it} onOpen={() => goBrowse(tabOf(it.level), it.kind)} />
            ))}
          </div>
        ) : (
          <p className="dash-empty">No results</p>
        )}
      </main>
    );
  }

  return (
    <main className="dash">
      {head}
      {search}

      <div className="landing">
        <div className="greet-wrap">
          <h1 className="greet">{name ? `Moni, ${name}` : 'Moni'}</h1>
          <p className="greet-date">{today}</p>
        </div>

        {query ? (
          hits.length ? (
            <section aria-label="Search results">
              <p className="sec-label">Results</p>
              <div className="dash-grid bare">
                {hits.map((it) => (
                  <Tile key={it.id} item={it} onOpen={() => goBrowse(tabOf(it.level), it.kind)} />
                ))}
              </div>
            </section>
          ) : (
            <p className="dash-empty">No results</p>
          )
        ) : (
          <>
            <section aria-label="Categories">
              <p className="sec-label">Categories</p>
              <div className="cat-grid">
                <button
                  type="button"
                  className="cat-card"
                  onClick={() => goBrowse('secondary', 'all')}
                >
                  <span className="cat-icon">
                    <GraduationCap size={20} strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <span className="cat-name">Secondary school</span>
                  <span className="cat-tags">
                    <i>MSCE</i>
                    <i>JCE</i>
                  </span>
                  <span className="cat-count">{SEC_SUBJECT_COUNT} subjects</span>
                </button>
                <button
                  type="button"
                  className="cat-card"
                  onClick={() => goBrowse('primary', 'all')}
                >
                  <span className="cat-icon">
                    <School size={20} strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <span className="cat-name">Primary school</span>
                  <span className="cat-tags">
                    <i>Standard 1 – 8</i>
                  </span>
                  <span className="cat-count">{PRIM_SUBJECT_COUNT} subjects</span>
                </button>
              </div>
            </section>

            <section aria-label="Quick access">
              <p className="sec-label">Quick access</p>
              <div className="quick-grid">
                {QUICK_KINDS.map((k) => {
                  const Icon = KIND_ICON[k];
                  return (
                    <button
                      key={k}
                      type="button"
                      className="quick-card"
                      onClick={() => goBrowse('secondary', k)}
                    >
                      <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                      <span>{KIND_LABEL[k]}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section aria-label="Featured">
              <p className="sec-label">Featured</p>
              <div className="feat-row">
                {FEATURED.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    className="feat-card"
                    onClick={() => goBrowse(tabOf(it.level), it.kind)}
                  >
                    <img src={it.thumb} alt={it.title} loading="lazy" />
                    <span className="feat-cap">{it.title}</span>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
