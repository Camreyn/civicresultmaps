import { useEffect, useState, type FormEvent } from "react";
import { Bookmark } from "lucide-react";
import { maxSaved, nameLimit, readSaved, storageKey, type SavedComparison } from "./saved-comparisons";
import styles from "./saved-views.module.css";

function load() {
  try {
    return readSaved(window.localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

function NameForm({ initial = "", submit, cancel }: {
  initial?: string; submit: (name: string) => boolean; cancel?: () => void;
}) {
  const [name, setName] = useState(initial);
  function save(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && submit(name.trim())) setName("");
  }
  return (
    <form className={styles.line} onSubmit={save}>
      <input aria-label={cancel ? "New comparison name" : "Comparison name"} placeholder="Name this comparison"
        value={name} onChange={e => setName(e.target.value)} required maxLength={nameLimit} />
      <button type="submit" disabled={!name.trim()}>{cancel ? "Save name" : "Save comparison"}</button>
      {cancel && <button type="button" onClick={cancel}>Cancel</button>}
    </form>
  );
}

export function SavedViews({ query, revision }: { query: string; revision?: string }) {
  const [views, setViews] = useState<SavedComparison[] | null>([]);
  const [editing, setEditing] = useState<{ query: string; action: "rename" | "delete" }>();
  const [feedback, setFeedback] = useState("");
  const [writeFailed, setWriteFailed] = useState(false);
  const current = views?.find(view => view.query === query);
  const changed = current && revision && current.revision !== revision;

  useEffect(() => {
    setViews(load());
    function refresh(event: StorageEvent) {
      if (event.key !== null && event.key !== storageKey) return;
      setViews(load());
      setEditing(undefined);
      setFeedback("");
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);

  function commit(next: SavedComparison[], message: string) {
    const latest = load();
    if (!latest || JSON.stringify(latest) !== JSON.stringify(views)) {
      setViews(latest);
      setEditing(undefined);
      setFeedback("Saved comparisons changed in another tab. Check the list and try again.");
      return false;
    }
    if (new Set(next.map(view => view.name.toLowerCase())).size !== next.length) {
      setFeedback("Choose a different name. That name is already in use.");
      return false;
    }
    const raw = JSON.stringify(next);
    if (!readSaved(raw)) {
      setFeedback("This view could not be saved. Use Share view for a live link.");
      return false;
    }
    try {
      if (next.length) window.localStorage.setItem(storageKey, raw);
      else window.localStorage.removeItem(storageKey);
    } catch {
      setWriteFailed(true);
      setFeedback("Changes could not be saved in this browser.");
      return false;
    }
    setWriteFailed(false);
    setViews(next);
    setEditing(undefined);
    setFeedback(message);
    return true;
  }

  return (
    <div className={styles.library}>
      {changed && <p role="status" className={styles.notice}>
        Data changed since you saved this comparison. Saved revision: {current.revision}. Showing live revision: {revision}.
      </p>}
      <details>
        <summary><Bookmark aria-hidden size={15} /> Saved comparisons ({views?.length ?? 0})</summary>
        <p>Saved only in this browser. Reopening loads current data. Names stay out of links and printed briefs.</p>
        {views && (!revision ? <p>Saving requires a loaded data revision.</p>
          : current ? <p>This view is saved as <strong>{current.name}</strong>.{" "}
            {changed && <button type="button" onClick={() => commit(
              views.map(view => view === current ? { ...view, revision } : view), "Saved revision updated.",
            )}>Update saved revision</button>}</p>
          : views.length >= maxSaved ? <p>Delete a comparison to save another. Limit: {maxSaved}.</p>
          : <NameForm key={query} submit={name => commit([{ name, query, revision }, ...views], "Comparison saved on this device.")} />)}
        {(!views || writeFailed) && <p className={styles.notice}>
          Browser storage unavailable. <a href={"/compare?" + query}>Bookmark this live comparison</a> or use Share view.
        </p>}
        <span role="status">{feedback}</span>
        {views && views.length > 0 && <ul>
          {views.map(view => {
            const params = new URLSearchParams(view.query);
            const action = editing?.query === view.query ? editing.action : undefined;
            return <li key={view.query}>
              <div className={styles.line}>
                <div>
                  <a aria-label={"Open " + view.name} href={"/compare?" + view.query}>{view.name}</a>
                  <small>{params.get("from")}–{params.get("to")} · {params.get("pins")?.replaceAll(",", ", ") || params.get("fips") || params.get("state") || "National"} · {view.revision}</small>
                </div>
                {!action && <>
                  <button type="button" aria-label={"Rename " + view.name} onClick={() => setEditing({ query: view.query, action: "rename" })}>Rename</button>
                  <button type="button" aria-label={"Delete " + view.name} onClick={() => setEditing({ query: view.query, action: "delete" })}>Delete</button>
                </>}
              </div>
              {action === "rename" && <NameForm initial={view.name} cancel={() => setEditing(undefined)}
                submit={name => commit(views.map(item => item === view ? { ...item, name } : item), "Comparison renamed.")} />}
              {action === "delete" && <div className={styles.line}>
                <span>Delete this saved comparison?</span>
                <button type="button" onClick={() => commit(views.filter(item => item !== view), "Comparison deleted.")}>Confirm delete</button>
                <button type="button" onClick={() => setEditing(undefined)}>Cancel</button>
              </div>}
            </li>;
          })}
        </ul>}
      </details>
    </div>
  );
}
