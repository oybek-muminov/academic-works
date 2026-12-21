"use client";
import { useEffect, useState, useRef, useLayoutEffect } from "react";
import { supabase } from "../lib/supabase";
import Link from "next/link";
import Eye from "./Eye";
import { matches } from "./Authors";
import { normalizeDoi, doiUrl, doiApiPath } from "../lib/works";
import { openWorkFile } from "../lib/files";

import { directory } from "./OrcidBadge";
import { linkedAuthors, namesInOrder } from "../lib/authorNames";
import "./Archive.css";
export default function DocumentRow({ w, facets, orcid }) {
  const [row, setRow] = useState(null);
  return (
    <>
      <button
        type="button"
        className="om-row"
        aria-haspopup="dialog"
        onClick={(e) => setRow(e.currentTarget)}
      >
        <strong className="om-title">{w.title}</strong>
        {facets[1].length > 0 && (
          <span className="om-names">{facets[1].join(", ")}</span>
        )}
      </button>
      {row && (
        <DocumentCard
          w={w}
          facets={facets}
          row={row}
          orcid={orcid}
          dismiss={() => setRow(null)}
        />
      )}
    </>
  );
}
function DocumentCard({ w, facets, row, orcid, dismiss }) {
  const dialog = useRef(null),
    close = useRef(null);
  const [profiles, setProfiles] = useState([]);
  const [links, setLinks] = useState([]);
  const [extra, setExtra] = useState(null);
  const workId = orcid ? w.match?.id : w.id;
  const year = facets[3][0] || extra?.year;
  const file = orcid ? w.match : w;
  const doi = w.doi || file?.doi;
  const detailsPath =
    orcid && w.putCode && !facets[1].length
      ? "/api/orcid/" +
        encodeURIComponent(orcid) +
        "/work/" +
        encodeURIComponent(w.putCode)
      : !facets[3].length && w.is_public === false && doiApiPath(doi)
        ? "/api/doi/" + doiApiPath(doi)
        : null;
  useEffect(() => {
    if (!detailsPath) return;
    const c = new AbortController();
    fetch(detailsPath, { signal: c.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!c.signal.aborted) setExtra(data);
      })
      .catch(() => {});
    return () => c.abort();
  }, [detailsPath]);
  useEffect(() => {
    let live = true;
    directory().then(({ data }) => {
      if (live && data) setProfiles(data);
    });
    if (workId)
      supabase
        .from("work_authors")
        .select("position,name,profile_id")
        .eq("work_id", workId)
        .order("position")
        .then(({ data }) => {
          if (live && data) setLinks(linkedAuthors(data));
        });
    return () => {
      live = false;
    };
  }, [workId]);
  const authors = links.length
    ? links
    : (facets[1].length ? facets[1] : namesInOrder(extra?.authors)).map(
        (name) => ({ name }),
      );
  useLayoutEffect(() => {
    const d = dialog.current,
      s = d.firstChild,
      m = s.lastChild,
      r = row.getBoundingClientRect();
    const root = document.documentElement;
    const gutter = innerWidth - root.clientWidth;
    const prev = root.style.paddingRight;
    if (gutter) root.style.paddingRight = gutter + "px";
    d.showModal();
    function layout() {
      const rect = row.getBoundingClientRect(),
        edge = Math.max(0, Math.min(22, rect.left - 8));
      s.style.setProperty("--pad", Math.max(14, edge) + "px");
      s.style.left = rect.left - edge + "px";
      s.style.width = rect.width + edge * 2 + "px";
      s.style.maxHeight = d.clientHeight - 20 + "px";
      s.style.top =
        Math.max(
          10,
          Math.min(rect.top - 9, d.clientHeight - s.offsetHeight - 10),
        ) + "px";
    }
    layout();
    const end = s.getBoundingClientRect(),
      dy = r.top - end.top;
    let animations = [],
      closing = false,
      alive = true;
    const backdrop = "rgba(16,40,32,.19)";
    d.style.backgroundColor = backdrop;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const opts = {
        duration: 280,
        fill: "both",
        easing: "cubic-bezier(.23,.72,.3,1)",
      };
      animations = [
        s.animate(
          [
            {
              transform: "translateY(" + dy + "px)",
              boxShadow: "0 0 0 transparent",
            },
            {
              transform: "translateY(0)",
              boxShadow: getComputedStyle(s).boxShadow,
            },
          ],
          opts,
        ),
        s.animate(
          [{ height: r.height + "px" }, { height: end.height + "px" }],
          { ...opts, delay: 38, duration: 242 },
        ),
        d.animate(
          [{ backgroundColor: "transparent" }, { backgroundColor: backdrop }],
          opts,
        ),
        m.animate(
          [
            { opacity: 0, transform: "translateY(-5px)" },
            { opacity: 1, transform: "none" },
          ],
          { ...opts, delay: 55, duration: 225 },
        ),
      ];
      s.style.overflow = "hidden";
      animations[0].onfinish = () => {
        if (!closing && animations.length) {
          s.style.overflow = "auto";
          animations[1].effect.updateTiming({ fill: "backwards" });
          layout();
        }
      };
    }
    row.style.opacity = "0";
    function resize() {
      if (closing) return;
      animations.forEach((a) => a.cancel());
      animations = [];
      s.style.overflow = "auto";
      layout();
    }
    // Metadata can arrive after the lift animation and change the height.
    const observer = new ResizeObserver(() => {
      if (
        !closing &&
        (!animations.length || animations[0].playState === "finished")
      )
        layout();
    });
    observer.observe(s.firstChild);
    observer.observe(m);
    window.addEventListener("resize", resize);
    close.current = async () => {
      if (closing) return;
      closing = true;
      s.style.overflow = "hidden";
      if (animations.length) {
        animations[1].effect.setKeyframes([
          { height: r.height + "px" },
          { height: s.offsetHeight + "px" },
        ]);
        animations[1].effect.updateTiming({ fill: "both" });
      }
      for (const a of animations) {
        a.playbackRate = -1.3;
        a.play();
      }
      await Promise.allSettled(animations.map((a) => a.finished));
      if (alive) dismiss();
    };
    return () => {
      alive = false;
      observer.disconnect();
      window.removeEventListener("resize", resize);
      animations.forEach((a) => a.cancel());
      row.style.opacity = "";
      d.close();
      root.style.paddingRight = prev;
      row.focus({ preventScroll: true });
    };
  }, [row]);
  const url = doiUrl(doi);
  return (
    <dialog
      className="om-dialog"
      ref={dialog}
      aria-labelledby="om-title"
      onCancel={(e) => {
        e.preventDefault();
        close.current();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close.current();
      }}
    >
      <section className="om-sheet">
        <div className="om-head">
          <h2 id="om-title" className="om-title">
            {w.title}
          </h2>
          {!!authors.length && (
            <div className="om-names">
              {authors.map(({ name, profile_id }, i) => {
                const possible = profile_id
                  ? []
                  : profiles.filter((p) => matches(name, p.full_name));
                const id =
                  profile_id || (possible.length === 1 ? possible[0].id : null);
                return (
                  <span key={i}>
                    {i > 0 ? ", " : ""}
                    {id ? (
                      <Link
                        title={
                          profile_id
                            ? name
                            : "Ehtimoliy moslik · " + possible[0].full_name
                        }
                        href={"/user/" + id}
                      >
                        {name}
                      </Link>
                    ) : (
                      name
                    )}
                  </span>
                );
              })}
            </div>
          )}
        </div>
        <div className="om-meta">
          <div>
            {w.description && (
              <p className="mb-2 whitespace-pre-line">{w.description}</p>
            )}
            {[facets[0][0], w.journal, year].filter(Boolean).join(" · ")}
            {url && (
              <a href={url} rel="noopener noreferrer" target="_blank">
                DOI {normalizeDoi(doi)}
              </a>
            )}
          </div>
          <div className="om-tools">
            {!url && file?.file_url && (
              <button
                aria-label="Hujjatni ko‘rish"
                onClick={async () => {
                  try {
                    await openWorkFile(file.file_url, file.file_name);
                  } catch (err) {
                    alert(err.message);
                  }
                }}
              >
                <Eye />
              </button>
            )}
            <button className="om-solid" onClick={() => close.current()}>
              Yopish
            </button>
          </div>
        </div>
      </section>
    </dialog>
  );
}
