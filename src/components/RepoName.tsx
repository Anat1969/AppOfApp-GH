import { repoOf } from '../lib/format';
import type { AppData } from '../lib/types';
import { toast } from './Toasts';

/**
 * The repo under the description (Anat, 2026-12-06: "את השם של הריפו מתחת לתאור של כל אפליקציה ... כשארצה לשדרג אותה אוכל
 * לזהות את התיקייה שלה ולהעתיק אותו"): the name in mono, one click copies it. Without a repo the app page says so quietly.
 */
export default function RepoName({ app, quietWhenEmpty }: { app: Pick<AppData, 'repo' | 'githubUrl'>; quietWhenEmpty?: boolean }) {
  const name = repoOf(app);
  if (!name) return quietWhenEmpty ? null : <div className="repo-name empty mono">ריפו: טרם הוזן</div>;
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(name);
      toast(`שם הריפו הועתק: ${name}`);
    } catch {
      toast('ההעתקה נכשלה. אפשר לסמן את השם ולהעתיק ידנית.', 'error');
    }
  };
  return (
    <div className="repo-name mono">
      <span className="repo-label">ריפו</span>
      <button className="repo-copy" dir="ltr" onClick={copy} title={`העתקת שם הריפו: ${name}`}>
        {name}
      </button>
      <span className="repo-hint">לחיצה מעתיקה</span>
    </div>
  );
}
