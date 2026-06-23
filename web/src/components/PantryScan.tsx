import { useEffect, useMemo, useRef, useState } from "react";

import { analyzePantry, fileToDownscaledDataUrl, getUsuals, loadFrequency, loadThings, type FreqData } from "../lib/api";
import { combineThings } from "../lib/cadence";
import { factsForName } from "../lib/productFacts";
import { useStore } from "../lib/store";
import type { Ingredient, Thing, Usual } from "../lib/types";
import { HoverInfo } from "./HoverInfo";

export function PantryScan() {
  const { pantry, setPantry, manualThings } = useStore();

  // Cadence data so scanned items can show "last bought" etc. on hover.
  const [things, setThings] = useState<Thing[]>([]);
  const [usuals, setUsuals] = useState<Usual[]>([]);
  const [freq, setFreq] = useState<FreqData | null>(null);
  useEffect(() => {
    let alive = true;
    void loadThings().then((t) => { if (alive && t?.things) setThings(t.things); });
    void getUsuals().then((u) => { if (alive) setUsuals(u.usuals); });
    void loadFrequency().then((f) => { if (alive) setFreq(f); });
    return () => { alive = false; };
  }, []);
  const allThings = useMemo(() => combineThings(things, manualThings), [things, manualThings]);
  const factsOf = useMemo(() => {
    const cache = new Map<string, ReturnType<typeof factsForName>>();
    return (name: string) => {
      let f = cache.get(name);
      if (!f) { f = factsForName(name, allThings, usuals, freq); cache.set(name, f); }
      return f;
    };
  }, [allThings, usuals, freq]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [manual, setManual] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    try {
      const list = Array.from(files).slice(0, 8 - photos.length);
      const urls = await Promise.all(list.map((f) => fileToDownscaledDataUrl(f)));
      setPhotos((p) => [...p, ...urls].slice(0, 8));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read those photos");
    }
  };

  const scan = async () => {
    if (photos.length === 0) return;
    setScanning(true);
    setError(null);
    try {
      const found = await analyzePantry(photos);
      // Merge with existing pantry, de-duping by lowercased name.
      const seen = new Set(pantry.map((i) => i.name.toLowerCase()));
      const merged = [...pantry];
      for (const f of found) {
        if (f?.name && !seen.has(f.name.toLowerCase())) {
          seen.add(f.name.toLowerCase());
          merged.push({ name: f.name, category: f.category ?? "Other" });
        }
      }
      setPantry(merged);
      setPhotos([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed");
    } finally {
      setScanning(false);
    }
  };

  const addManual = () => {
    const name = manual.trim();
    if (!name) return;
    if (!pantry.some((i) => i.name.toLowerCase() === name.toLowerCase())) {
      setPantry([...pantry, { name, category: "Other" } as Ingredient]);
    }
    setManual("");
  };

  const remove = (name: string) => setPantry(pantry.filter((i) => i.name !== name));

  return (
    <div className="stack">
      <div className="card stack">
        <div>
          <h2 className="cardTitle">Scan your fridge &amp; pantry</h2>
          <p className="muted">
            Take photos of your open fridge and pantry on your phone, then add them here. Claude reads
            them and lists what you already have so it isn't on the shopping list. You can also skip this.
          </p>
        </div>

        <div
          className={`dropzone${drag ? " drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void addFiles(e.dataTransfer.files);
          }}
        >
          <p style={{ margin: "0 0 12px" }}>📷 Drag photos here, or</p>
          <button className="btn primary" onClick={() => fileRef.current?.click()} disabled={photos.length >= 8}>
            Add photos
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            hidden
            onChange={(e) => {
              void addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <p className="muted" style={{ margin: "12px 0 0", fontSize: 13 }}>
            Up to 8 photos. They're sent only to analyse your items, never stored.
          </p>
        </div>

        {photos.length > 0 && (
          <>
            <div className="thumbs">
              {photos.map((src, i) => (
                <div className="thumb" key={i}>
                  <img src={src} alt={`pantry ${i + 1}`} />
                  <button onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))} aria-label="Remove photo">
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button className="btn primary block lg" onClick={scan} disabled={scanning}>
              {scanning ? "Scanning…" : `Scan ${photos.length} photo${photos.length === 1 ? "" : "s"}`}
            </button>
          </>
        )}

        {error && <p className="error">{error}</p>}
      </div>

      <div className="card stack">
        <div className="spread">
          <h2 className="cardTitle" style={{ margin: 0 }}>Your items ({pantry.length})</h2>
          {pantry.length > 0 && (
            <button className="linkBtn" onClick={() => setPantry([])}>
              Clear all
            </button>
          )}
        </div>
        {pantry.length === 0 ? (
          <p className="muted">Nothing yet. Scan photos above, or type items in manually.</p>
        ) : (
          <div className="chips">
            {pantry.map((i) => (
              <span className="chip" key={i.name}>
                <HoverInfo {...factsOf(i.name)}>{i.name}</HoverInfo>
                <button onClick={() => remove(i.name)} aria-label={`Remove ${i.name}`}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="row">
          <input
            type="text"
            placeholder="Add an item, e.g. cheddar cheese"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addManual()}
            style={{ flex: 1 }}
          />
          <button className="btn" onClick={addManual}>
            Add
          </button>
        </div>
      </div>
    </div>
  );
}
