"use client";
import { useEffect, useState, useRef, useMemo } from "react";
import { namesInOrder } from "../lib/authorNames";
import {
  CATEGORIES,
  matchesWork,
  visibleCategory,
  normalizeDoi,
  doiApiPath,
} from "../lib/works";
import "./Archive.css";

// Fetch missing metadata only when that filter opens, with two requests at most in flight.
function useDetails(keys, enabled) {
  const [values, setValues] = useState({});
  const [pending, setPending] = useState(false);
  const seen = useRef(new Set());
  useEffect(() => {
    if (!enabled) return;
    const paths = JSON.parse(keys).filter((path) => !seen.current.has(path));
    const c = new AbortController();
    async function run() {
      while (paths.length && !c.signal.aborted) {
        const path = paths.shift();
        try {
          const response = await fetch(path, { signal: c.signal });
          if (!response.ok) continue;
          const result = await response.json();
          if (c.signal.aborted) return;
          seen.current.add(path);
          setValues((old) => ({
            ...old,
            [path]: { year: result.year, authors: result.authors },
          }));
        } catch {
          /* Keep the original data available on a failed lookup. */
        }
      }
    }
    if (paths.length) setPending(true);
    Promise.all([run(), run()]).then(() => {
      if (!c.signal.aborted) setPending(false);
    });
    return () => c.abort();
  }, [keys, enabled]);
  return [values, enabled && pending];
}
const byDoi = (w) =>
  doiApiPath(w.doi) ? "/api/doi/" + doiApiPath(w.doi) : null;
const byOrcid = (w, id) =>
  id && w.putCode
    ? "/api/orcid/" +
      encodeURIComponent(id) +
      "/work/" +
      encodeURIComponent(w.putCode)
    : null;
export function useWorkFilters(
  works,
  { account = false, orcid = "", enabled = true } = {},
) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState([[], [], [], []]);
  const [dates, setDates] = useState({});
  const [loading, setLoading] = useState(false);
  const [menu, setMenu] = useState(-1);
  const [offset, setOffset] = useState(0);
  const nav = useRef(null);
  const identifiers = useMemo(
    () =>
      JSON.stringify(
        works
          .map((w) => normalizeDoi(w.doi))
          .filter(Boolean)
          .sort(),
      ),
    [works],
  );
  useEffect(() => {
    if (orcid || identifiers === "[]") return;
    const c = new AbortController();
    setLoading(true);
    fetch("/api/public-years", { signal: c.signal })
      .then((r) => (r.ok ? r.json() : {}))
      .then((data) => {
        if (!c.signal.aborted) setDates(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [identifiers, orcid]);

  const yearPaths = JSON.stringify([
    ...new Set(
      account
        ? works
            .filter((w) => !w.is_public && !w.year)
            .map(byDoi)
            .filter(Boolean)
        : [],
    ),
  ]);
  const authorPaths = JSON.stringify([
    ...new Set(
      orcid
        ? works
            .filter((w) => !w.authors)
            .map((w) => byOrcid(w, orcid))
            .filter(Boolean)
        : [],
    ),
  ]);
  const [extraYears, fetchingYears] = useDetails(
    yearPaths,
    enabled && menu === 3,
  );
  const [extraNames, fetchingNames] = useDetails(
    authorPaths,
    enabled && menu === 1,
  );
  useEffect(() => {
    if (!enabled) setMenu(-1);
  }, [enabled]);
  const rows = useMemo(
    () =>
      works.map((w) => ({
        w,
        facets: [
          [visibleCategory(w.category_id)].filter(Boolean),
          namesInOrder(w.authors || extraNames[byOrcid(w, orcid)]?.authors),
          [w.journal?.trim()].filter(Boolean),
          [w.year || dates[normalizeDoi(w.doi)] || extraYears[byDoi(w)]?.year]
            .filter(Boolean)
            .map(String),
        ],
      })),
    [works, dates, extraYears, extraNames, orcid],
  );
  const options = useMemo(
    () =>
      [
        CATEGORIES.slice(1),
        ...[1, 2, 3].map((i) =>
          Array.from(new Set(rows.flatMap((r) => r.facets[i]))).sort((a, b) =>
            a.localeCompare(b, "uz"),
          ),
        ),
      ].map((v, i) => (i === 3 ? v.reverse() : v)),
    [rows],
  );
  const filtered = rows.filter(
    ({ w, facets }) =>
      (matchesWork(w, { search }) ||
        (w.type || "").toLowerCase().includes(search.trim().toLowerCase()) ||
        facets[1]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase())) &&
      selected.every(
        (s, i) =>
          !s.length ||
          s[i === 1 ? "every" : "some"]((x) => facets[i].includes(x)),
      ),
  );
  useEffect(() => {
    if (menu < 0) return;
    function outside(e) {
      if (!nav.current?.contains(e.target)) setMenu(-1);
    }
    function esc(e) {
      if (e.key === "Escape") {
        nav.current?.children[menu]?.focus();
        setMenu(-1);
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  function change(next) {
    setSelected((old) => old.map((s, i) => (i === menu ? next : s)));
  }
  const controls = (
    <div className="om-controls">
      <label className="om-search">
        <svg
          width="20"
          height="20"
          stroke="#587067"
          fill="none"
          strokeWidth="1.7"
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="6.5" />
          <path d="M13 13l6 6" />
        </svg>
        <input
          type="search"
          placeholder="Hujjat yoki muallifni qidirish"
          aria-label="Qidirish"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <div className="om-nav" ref={nav}>
        {["Barchasi", "Muallif", "Jurnal", "Chop etilgan"].map((label, i) => (
          <button
            key={label}
            className={"om-filter " + (selected[i].length ? "selected" : "")}
            title={selected[i].join(", ") || label}
            aria-expanded={menu === i}
            onClick={(e) => {
              setOffset(e.currentTarget.offsetLeft);
              setMenu(menu === i ? -1 : i);
            }}
          >
            {label}
          </button>
        ))}
        {menu >= 0 && (
          <div
            key={menu}
            className="om-menu"
            aria-busy={fetchingNames || fetchingYears || loading}
            style={{
              left: "min(" + offset + "px, max(0px, 100% - 300px))",
            }}
          >
            <div>
              {options[menu].length === 0 && (
                <p>
                  {(menu === 3 && (loading || fetchingYears)) || fetchingNames
                    ? "Yuklanmoqda…"
                    : "Ma’lumot topilmadi"}
                </p>
              )}
              {options[menu].map((x) => (
                <label key={x}>
                  <input
                    type="checkbox"
                    checked={selected[menu].includes(x)}
                    onChange={(e) =>
                      change(
                        e.target.checked
                          ? [...selected[menu], x]
                          : selected[menu].filter((v) => v !== x),
                      )
                    }
                  />
                  {x}
                </label>
              ))}
            </div>
            <footer>
              <button onClick={() => change([])}>Tozalash</button>
              <button
                className="om-solid"
                onClick={() => {
                  nav.current.children[menu].focus();
                  setMenu(-1);
                }}
              >
                Tayyor
              </button>
            </footer>
          </div>
        )}
      </div>
    </div>
  );
  return { controls, filtered, dates };
}
