/* Study Malawi — dashboard catalogue data.
   Secondary: MSCE / JCE levels. Primary: one flat category. */

export type Kind = 'book' | 'notes' | 'paper' | 'key';
export type Level = 'msce' | 'jce' | 'primary' | 'both';

export type Item = {
  id: string;
  title: string;
  subject: string;
  kind: Kind;
  level: Level;
  thumb: string;
};

export const KIND_LABEL: Record<Kind, string> = {
  book: 'Books',
  notes: 'Notes',
  paper: 'Papers',
  key: 'Marking keys',
};

/* ---------- thumbnails ---------- */

const PAPER_POOL = [
  '/thumbs/paper-bio-1.jpg',
  '/thumbs/paper-bio-2.jpg',
  '/thumbs/paper-agri-1.jpg',
  '/thumbs/paper-agri-2.jpg',
  '/thumbs/paper-eng-1.jpg',
  '/thumbs/paper-eng-2.jpg',
];

const NOTES = ['/thumbs/notes-1.jpg', '/thumbs/notes-2.jpg'];
const KEYS = ['/thumbs/marking-1.jpg', '/thumbs/marking-2.jpg'];

type SecSubject = {
  name: string;
  jce: string;
  msce: string;
  paper?: string;
  paper2?: string;
};

const SEC_SUBJECTS: SecSubject[] = [
  { name: 'Mathematics', jce: '/thumbs/sec-math-jce.jpg', msce: '/thumbs/sec-math-msce.jpg' },
  { name: 'English', jce: '/thumbs/sec-english-1.jpg', msce: '/thumbs/sec-english-2.jpg', paper: '/thumbs/paper-eng-1.jpg', paper2: '/thumbs/paper-eng-2.jpg' },
  { name: 'Chichewa', jce: '/thumbs/sec-chich-1.jpg', msce: '/thumbs/sec-chich-2.jpg' },
  { name: 'Biology', jce: '/thumbs/sec-bio-jce.jpg', msce: '/thumbs/sec-bio-msce.jpg', paper: '/thumbs/paper-bio-1.jpg', paper2: '/thumbs/paper-bio-2.jpg' },
  { name: 'Agriculture', jce: '/thumbs/sec-agri-msce.jpg', msce: '/thumbs/sec-agri-msce.jpg', paper: '/thumbs/paper-agri-1.jpg', paper2: '/thumbs/paper-agri-2.jpg' },
  { name: 'Chemistry', jce: '/thumbs/sec-chem-1.jpg', msce: '/thumbs/sec-chem-2.jpg' },
  { name: 'Physics', jce: '/thumbs/sec-phys-1.jpg', msce: '/thumbs/sec-phys-2.jpg' },
  { name: 'Geography', jce: '/thumbs/gen-8.jpg', msce: '/thumbs/gen-8.jpg' },
  { name: 'History', jce: '/thumbs/gen-5.jpg', msce: '/thumbs/gen-5.jpg' },
  { name: 'Computer Studies', jce: '/thumbs/gen-1.jpg', msce: '/thumbs/gen-1.jpg' },
  { name: 'Home Economics', jce: '/thumbs/gen-3.jpg', msce: '/thumbs/gen-3.jpg' },
  { name: 'Business Studies', jce: '/thumbs/gen-6.jpg', msce: '/thumbs/gen-6.jpg' },
  { name: 'Social & Development Studies', jce: '/thumbs/gen-2.jpg', msce: '/thumbs/gen-2.jpg' },
  { name: 'Life Skills', jce: '/thumbs/gen-7.png', msce: '/thumbs/gen-7.png' },
];

const PRIM_SUBJECTS = [
  'English',
  'Mathematics',
  'Chichewa',
  'Integrated Science',
  'Social & Religious Studies',
  'Expressive Arts',
  'Agriculture',
  'Life Skills',
  'Computer Studies',
];

const PRIM_THUMBS = ['/thumbs/prim-1.jpg', '/thumbs/prim-2.jpg', '/thumbs/prim-3.png'];

/* ---------- items ---------- */

const secItems: Item[] = SEC_SUBJECTS.flatMap((s, i) => {
  const bookJce: Item = { id: `sec-${i}-book-jce`, title: `${s.name} — JCE`, subject: s.name, kind: 'book', level: 'jce', thumb: s.jce };
  const bookMsce: Item = { id: `sec-${i}-book-msce`, title: `${s.name} — MSCE`, subject: s.name, kind: 'book', level: 'msce', thumb: s.msce };
  const notes: Item = { id: `sec-${i}-notes`, title: `${s.name} Notes`, subject: s.name, kind: 'notes', level: 'both', thumb: NOTES[i % 2] };
  const paperMsce: Item = {
    id: `sec-${i}-paper-msce`,
    title: `${s.name} MSCE 2024`,
    subject: s.name,
    kind: 'paper',
    level: 'msce',
    thumb: s.paper ?? PAPER_POOL[i % PAPER_POOL.length],
  };
  const paperJce: Item = {
    id: `sec-${i}-paper-jce`,
    title: `${s.name} JCE 2024`,
    subject: s.name,
    kind: 'paper',
    level: 'jce',
    thumb: s.paper2 ?? PAPER_POOL[(i + 3) % PAPER_POOL.length],
  };
  const keyMsce: Item = { id: `sec-${i}-key-msce`, title: `${s.name} MSCE 2023 Key`, subject: s.name, kind: 'key', level: 'msce', thumb: KEYS[i % 2] };
  const keyJce: Item = { id: `sec-${i}-key-jce`, title: `${s.name} JCE 2023 Key`, subject: s.name, kind: 'key', level: 'jce', thumb: KEYS[(i + 1) % 2] };
  return [bookJce, bookMsce, notes, paperMsce, paperJce, keyMsce, keyJce];
});

const primItems: Item[] = PRIM_SUBJECTS.flatMap((name, i) => [
  { id: `prim-${i}-book`, title: name, subject: name, kind: 'book' as const, level: 'primary' as const, thumb: PRIM_THUMBS[i % 3] },
  { id: `prim-${i}-notes`, title: `${name} Notes`, subject: name, kind: 'notes' as const, level: 'primary' as const, thumb: NOTES[i % 2] },
  { id: `prim-${i}-paper`, title: `${name} Paper 2024`, subject: name, kind: 'paper' as const, level: 'primary' as const, thumb: PAPER_POOL[i % PAPER_POOL.length] },
  { id: `prim-${i}-key`, title: `${name} Key 2024`, subject: name, kind: 'key' as const, level: 'primary' as const, thumb: KEYS[i % 2] },
]);

export const ITEMS: Item[] = [...secItems, ...primItems];

/* ---------- landing ---------- */

export const SEC_SUBJECT_COUNT = SEC_SUBJECTS.length;
export const PRIM_SUBJECT_COUNT = PRIM_SUBJECTS.length;

/* A few thumbnails for the landing strip — a sample across kinds, levels and schools. */
const FEATURED_IDS = [
  'sec-0-book-msce', // Mathematics — MSCE book
  'sec-3-paper-msce', // Biology MSCE 2024 paper
  'sec-1-notes', // English Notes
  'sec-5-book-jce', // Chemistry — JCE book
  'prim-0-book', // Primary English book
  'sec-3-key-msce', // Biology MSCE 2023 key
];

export const FEATURED: Item[] = FEATURED_IDS.map(
  (id) => ITEMS.find((it) => it.id === id)!,
).filter(Boolean);
