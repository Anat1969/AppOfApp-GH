import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type { AppData, Facet } from '../lib/types';
import type { Route } from '../lib/route';
import { actionOf, related } from '../lib/facets';
import { MagazineFor } from './Magazine';
import FacetTags from './FacetTags';
import AppCard from './AppCard';
import { copyShare, shareUrl } from '../lib/share';
import { activityOf, addressKey, clean, repoOf, repoPatch, fmtDate, platformOf, siteUrl, stripArrows, withProtocol, createdOf } from '../lib/format';
import { edit, uploadImage } from '../lib/supabase';
import CoverFrame from './CoverFrame';
import RichText from './RichText';
import MarkedTextarea from './MarkedTextarea';
import ChangeLog from './ChangeLog';
import Notes from './Notes';
import { toast } from './Toasts';
import RepoName from './RepoName';
import PhoneLink from './PhoneLink';
import CinemaLink from './CinemaLink';

interface Props {
  app: AppData;
  sheet: string;
  apps: AppData[];
  sheets: Map<string, string>;
  facets: Facet[];
  go: (p: Partial<Route>) => void;
  /** Paging: the neighbours in the list the app was opened from, and which list that is. */
  seq: { prev?: AppData; next?: AppData; pos: number; total: number; label: string };
  onBack: () => void;
  onOpen: (id: string) => void;
  onChange: (a: AppData) => void;
  /** A change saved on another device, shown without saving it again. */
  onReceive?: (id: string, patch: Partial<AppData>) => void;
}

type Field = 'desc' | 'problem' | 'solution';

const LINKS: { url: keyof AppData; label: keyof AppData; fallback: string }[] = [
  { url: 'websiteUrl', label: 'websiteUrlLabel', fallback: 'אתר' },
  { url: 'editUrl', label: 'editUrlLabel', fallback: 'עריכה בפלטפורמה' },
  { url: 'githubUrl', label: 'githubUrlLabel', fallback: 'GitHub' },
  { url: 'supabaseProjectUrl', label: 'supabaseUrlLabel', fallback: 'מסד נתונים' },
];

export default function AppPage({ app, sheet, apps, sheets, facets, go, seq, onBack, onOpen, onChange, onReceive }: Props) {
  const [phone, setPhone] = useState(false);
  // No edit mode (Anat, 2026-11-04: "כן לערוך ללא מצב עריכה"): every block reads as a page and turns into its field on a
  // click; one block is open at a time, and every keystroke is saved by the store's autosave.
  const [open, setOpen] = useState<string | null>(null);
  const is = (k: string) => open === k;
  const tog = (k: string) => setOpen((o) => (o === k ? null : k));
  const editing = open !== null;
  useEffect(() => setOpen(null), [app.id]);
  /** Click on reading text opens its field, unless the click was the end of selecting text to copy. */
  const openOnClick = (k: string) => () => {
    if (String(getSelection?.() ?? '').trim()) return;
    setOpen(k);
  };
  const [gen, setGen] = useState<Field | 'all' | null>(null);
  const site = siteUrl(app);
  // Other apps that open the same address: a wrong link pasted or autofilled from another app shows up here.
  const key = addressKey(app);
  const sameLink = key ? apps.filter((x) => x.id !== app.id && addressKey(x) === key) : [];
  const act = actionOf(app.action);
  const domainLabels = (app.domains ?? []).map((d) => facets.find((f) => f.kind === 'domain' && f.value === d)?.label ?? d);
  const near = related(app, apps);
  const terms = [...(app.keywords ?? []), ...(app.concepts ?? []), ...domainLabels];
  const set = (p: Partial<AppData>) => onChange({ ...app, ...p });

  useEffect(() => {
    scrollTo({ top: 0, behavior: 'smooth' });
  }, [app.id]);

  const generate = async (field?: Field) => {
    setGen(field ?? 'all');
    try {
      const r = await edit<Record<Field, string>>('generate', {
        name: app.name,
        title: app.title,
        category: [act?.label, ...domainLabels].filter(Boolean).join(', '),
        url: site,
        current: { desc: clean(app.desc), problem: clean(app.problem), solution: clean(app.solution) },
      });
      set(field ? { [field]: r[field] } : { desc: r.desc, problem: r.problem, solution: r.solution });
      toast(field ? 'השדה נוסח מחדש' : 'התיאור, הבעיה והפתרון נוסחו מחדש');
    } catch (e) {
      toast(`הניסוח האוטומטי נכשל: ${(e as Error).message}`, 'error');
    } finally {
      setGen(null);
    }
  };

  const upload = (slot: 'cover' | 'logo') => async (f: File) => {
    try {
      const url = await uploadImage(app.id, slot, f);
      set(slot === 'cover' ? { coverImage: url } : { logoImage: url });
      toast('התמונה נשמרה');
    } catch (e) {
      toast(`העלאת התמונה נכשלה: ${(e as Error).message}`, 'error');
    }
  };

  const text = (field: Field, title: string, no: string) => (
    <section className={`panel text-panel p-${field}`} id={`read-${field}`}>
      <header className="panel-head">
        <h3>
          <span className="step-no mono">{no}</span>
          {title}
        </h3>
        <span className="panel-tools">
          <button className="link" onClick={() => generate(field)} disabled={!!gen}>
            {gen === field || gen === 'all' ? 'מנסח...' : 'ניסוח אוטומטי'}
          </button>
          <button className="link inline-edit" onClick={() => tog(field)}>
            {is(field) ? 'סיום' : 'עריכה'}
          </button>
        </span>
      </header>
      {is(field) ? (
        <MarkedTextarea value={app[field] ?? ''} onChange={(v) => set({ [field]: v })} label={title} />
      ) : (
        <div className="click-edit" onClick={openOnClick(field)} title="לחיצה לעריכה">
          {clean(app[field]) ? <RichText text={app[field]} lead terms={terms} tone={field === 'desc' ? 'desc' : field} /> : <p className="dim">טרם נכתב. לחיצה לכתיבה.</p>}
        </div>
      )}
    </section>
  );

  return (
    <motion.article
      key={app.id}
      className={`app-page ${editing ? 'is-editing' : ''}`}
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.2, 0.7, 0.2, 1] }}
    >
      <div className="crumbs">
        <button className="link" onClick={onBack}>
          כל האפליקציות
        </button>
        {act && (
          <>
            <span className="dim">/</span>
            <button className="link" onClick={() => go({ action: act.value, domain: null, ctx: null, app: null, q: '' })}>
              {act.label}
            </button>
          </>
        )}
        {/* Paging arrows, side by side (Anat, 2026-11-09). In Hebrew the next app is to the left. They sit at the far end
            of this row, away from the cover, which keeps its single action. */}
        {seq.total > 1 && (
          <nav className="seq-arrows" aria-label="דפדוף בין האפליקציות">
            <span className="mono dim">
              {seq.pos} מתוך {seq.total}
            </span>
            <button disabled={!seq.prev} onClick={() => seq.prev && onOpen(seq.prev.id)} aria-label={seq.prev ? `האפליקציה הקודמת: ${seq.prev.name}` : 'אין אפליקציה קודמת'} title={seq.prev ? `הקודמת: ${seq.prev.name}` : undefined}>
              <span aria-hidden>→</span>
            </button>
            <button disabled={!seq.next} onClick={() => seq.next && onOpen(seq.next.id)} aria-label={seq.next ? `האפליקציה הבאה: ${seq.next.name}` : 'אין אפליקציה הבאה'} title={seq.next ? `הבאה: ${seq.next.name}` : undefined}>
              <span aria-hidden>←</span>
            </button>
          </nav>
        )}
      </div>

      <div className="app-hero">
        <div className="app-visual">
          <div className="layers" aria-hidden>
            <span />
            <span />
          </div>
          <CoverFrame src={app.coverImage} alt={app.name} href={site} editing={is('cover')} onFile={upload('cover')} pasteAnywhere onUrl={(url) => set({ coverImage: url })} onPhone={onReceive ? () => setPhone(true) : undefined} />
          <div className="cover-change">
            <button className="link inline-edit" onClick={() => tog('cover')}>
              {is('cover') ? 'סיום החלפת התמונה' : 'החלפת תמונה'}
            </button>
          </div>
          {onReceive && (
            <PhoneLink
              app={app}
              open={phone}
              onClose={() => setPhone(false)}
              onReceive={(fresh) => {
                onReceive(app.id, { coverImage: fresh.coverImage, changeLog: fresh.changeLog, updatedAt: fresh.updatedAt });
                setPhone(false);
                toast('התמונה מהטלפון התקבלה ונשמרה');
              }}
            />
          )}
        </div>

        <div className="app-summary">
          <div className="titleblock mono">
            <div>
              <span>גיליון</span>
              <b>{sheet}</b>
            </div>
            <div>
              <span>פעולה</span>
              <b>{act?.short ?? '—'}</b>
            </div>
            <div>
              <span>פלטפורמה</span>
              <b>{platformOf(app.previewUrl) || '—'}</b>
            </div>
            <div>
              <span>נוצר</span>
              <b>{fmtDate(createdOf(app)) || '—'}</b>
            </div>
            <div>
              <span>עודכן</span>
              <b>{fmtDate(activityOf(app)) || '—'}</b>
            </div>
          </div>

          {is('title') ? (
            <div className="form">
              <label>
                <span className="mono">שם בתפריט</span>
                <input value={app.name} onChange={(e) => set({ name: e.target.value })} />
              </label>
              <label>
                <span className="mono">כותרת הדף</span>
                <input value={app.title ?? ''} onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && setOpen(null)} />
              </label>
              <button className="link inline-edit" onClick={() => setOpen(null)}>
                סיום
              </button>
            </div>
          ) : (
            <>
              {domainLabels.length > 0 && <div className="mono kicker">{domainLabels.join(' · ')}</div>}
              <h1 className="app-title click-edit" onClick={openOnClick('title')} title="לחיצה לעריכת השם">
                {app.name}
              </h1>
              {clean(app.title) && clean(app.title) !== app.name && clean(app.title) !== app.originalName && <p className="app-subtitle">{app.title}</p>}
              <FacetTags app={app} facets={facets} editing={false} onChange={onChange} go={go} />
              <button className="link inline-edit" onClick={() => tog('facets')}>
                {is('facets') ? 'סיום שינוי הסיווג' : 'שינוי סיווג ומילות מפתח'}
              </button>
            </>
          )}

          {is('desc') ? (
            <label className="form-block">
              <span className="mono">
                תיאור
                <span className="panel-tools">
                  <button className="link" onClick={() => generate()} disabled={!!gen}>
                    {gen === 'all' ? 'מנסח...' : 'ניסוח אוטומטי של כל השדות'}
                  </button>
                  <button className="link inline-edit" onClick={() => setOpen(null)}>
                    סיום
                  </button>
                </span>
              </span>
              <MarkedTextarea value={app.desc ?? ''} onChange={(v) => set({ desc: v })} label="תיאור" />
            </label>
          ) : (
            <div className="click-edit" onClick={openOnClick('desc')} title="לחיצה לעריכת התיאור">
              {clean(app.desc) ? <RichText className="app-desc" text={app.desc} lead terms={terms} tone="desc" /> : <p className="dim">אין עדיין תיאור. לחיצה לכתיבה.</p>}
            </div>
          )}
          <RepoName app={app} />


          {(
            <div className="app-links">
              {site && (
                <a className="solid big" href={site} target="_blank" rel="noopener noreferrer">
                  {stripArrows(app.primaryBtn) || 'כניסה לאפליקציה'}
                </a>
              )}
              {site && (
                <button className="ghost share-copy" onClick={() => copyShare(app)} title={shareUrl(app)}>
                  העתקת קישור עם תמונה
                </button>
              )}
              <CinemaLink appId={app.id} />
              {LINKS.filter((l) => app[l.url]).map((l) => (
                <a key={String(l.url)} className="ghost" href={withProtocol(String(app[l.url]))} target="_blank" rel="noopener noreferrer">
                  {String(app[l.label] ?? '') || l.fallback}
                </a>
              ))}
              <button className="link inline-edit" onClick={() => tog('links')}>
                {is('links') ? 'סיום עריכת הקישורים' : 'עריכת קישורים ופרטים'}
              </button>
            </div>
          )}
        </div>
      </div>

      {is('facets') && <FacetTags app={app} facets={facets} editing onChange={onChange} go={go} />}

      {is('links') && (
        <section className="panel links-form">
          <header className="panel-head">
            <h3>קישורים</h3>
          </header>
          <div className="form two">
            <label>
              <span className="mono">טקסט הכפתור הראשי</span>
              <input value={app.primaryBtn ?? ''} onChange={(e) => set({ primaryBtn: e.target.value })} placeholder="כניסה לאפליקציה" />
            </label>
            <label className="link-check">
              <span className="mono">קישור לאפליקציה</span>
              <input
                dir="ltr"
                value={app.previewUrl ?? ''}
                onChange={(e) => set({ previewUrl: e.target.value, linkAddedAt: e.target.value.trim() !== (app.previewUrl ?? '').trim() ? new Date().toISOString() : app.linkAddedAt })}
                placeholder="https://"
              />
              {/* See where the link really goes, next to the cover it should match (Anat, 2026-11-01). */}
              {site && (
                <span className="link-preview">
                  <img src={`https://image.thum.io/get/width/480/crop/300/${site}`} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                  <span className="mono">התמונה והכפתור פותחים: {site.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
                </span>
              )}
              {sameLink.length > 0 && (
                <span className="link-warn">הכתובת הזו כבר שמורה אצל: {sameLink.map((x) => x.name).join(', ')}. השינוי לא יישמר: לכל כתובת אפליקציה אחת.</span>
              )}
            </label>
            <label>
              <span className="mono">ריפו</span>
              <input dir="ltr" value={repoOf(app)} onChange={(e) => set(repoPatch(e.target.value))} placeholder="שם הריפו ב-GitHub" />
            </label>
            {LINKS.map((l) => (
              <div key={String(l.url)} className="pair">
                <label>
                  <span className="mono">שם הקישור</span>
                  <input value={String(app[l.label] ?? '')} onChange={(e) => set({ [l.label]: e.target.value })} placeholder={l.fallback} />
                </label>
                <label>
                  <span className="mono">{l.fallback}</span>
                  <input dir="ltr" value={String(app[l.url] ?? '')} onChange={(e) => set({ [l.url]: e.target.value })} placeholder="https://" />
                </label>
              </div>
            ))}
            <label>
              <span className="mono">מטרה בקצרה (לטבלה)</span>
              <input value={app.purpose ?? ''} onChange={(e) => set({ purpose: e.target.value })} />
            </label>
            <label>
              <span className="mono">לוגו</span>
              <CoverFrame className="logo" src={app.logoImage} alt="לוגו" editing onFile={upload('logo')} label="לוגו" />
            </label>
          </div>
        </section>
      )}

      <div className="analysis story">
        {text('problem', 'הבעיה', '01')}
        <span className="story-link mono" aria-hidden>
          ולכן
        </span>
        {text('solution', 'הפתרון', '02')}
      </div>

      <div className="analysis">
        <div className="block-edit">
          <ChangeLog app={app} editing={is('log')} onChange={onChange} />
          <button className="link inline-edit" onClick={() => tog('log')}>
            {is('log') ? 'סיום עריכת היומן' : 'הוספה ועריכה ביומן העבודה'}
          </button>
        </div>
        <div className="block-edit">
          <Notes app={app} editing={is('notes')} onChange={onChange} />
          <button className="link inline-edit" onClick={() => tog('notes')}>
            {is('notes') ? 'סיום עריכת ההערות' : 'הוספה ועריכה של הערות'}
          </button>
        </div>
      </div>

      <MagazineFor appId={app.id} />

      {near.length > 0 && (
        <section className="band related">
          <header className="band-head">
            <span className="mono">R</span>
            <h2>אפליקציות קשורות</h2>
            <span className="band-note">לפי תחום, פעולה, הקשר ומילות מפתח משותפים</span>
          </header>
          <div className="recent">
            {near.map((a, i) => (
              <AppCard
                key={a.id}
                app={a}
                sheet={sheets.get(a.id) ?? ''}
                category={(a.domains ?? []).map((d) => facets.find((f) => f.kind === 'domain' && f.value === d)?.label ?? d).join(' · ')}
                onOpen={() => onOpen(a.id)}
                index={i}
                compact
              />
            ))}
          </div>
        </section>
      )}

      {seq.total > 1 && (
        <nav className="sheet-seq" aria-label="דפדוף בין האפליקציות">
          <div className="seq-head mono">
            {seq.pos} מתוך {seq.total} · {seq.label}
          </div>
          <div className="seq-links">
            {seq.prev ? (
              <button className="seq-link prev" onClick={() => onOpen(seq.prev!.id)}>
                <span className="mono">הקודמת · {sheets.get(seq.prev.id)}</span>
                <b>{seq.prev.name}</b>
              </button>
            ) : (
              <span />
            )}
            {seq.next && (
              <button className="seq-link next" onClick={() => onOpen(seq.next!.id)}>
                <span className="mono">הבאה · {sheets.get(seq.next.id)}</span>
                <b>{seq.next.name}</b>
              </button>
            )}
          </div>
        </nav>
      )}

    </motion.article>
  );
}
