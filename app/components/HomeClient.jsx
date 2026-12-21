"use client";
import { watchPublicWorks } from "../lib/publicWorks";
import Bell, { useInbox } from "../components/Notifications";
import { useEffect, useState, useRef, useLayoutEffect } from "react";
import { supabase } from "../lib/supabase";
import Link from "next/link";
import Eye from "./Eye";
import { matches } from "./Authors";
import {
  normalizeDoi,
  doiUrl,
} from "../lib/works";
import { openWorkFile } from "../lib/files";

import { directory } from "./OrcidBadge";
import { linkedAuthors } from "../lib/authorNames";
import {useWorkFilters} from "./WorkFilters";
export default function HomeClient({
  works: initialWorks = [],
  initialError = false,
}) {
  const [works, setWorks] = useState(initialWorks);
  const [failed, setFailed] = useState(initialError);
  useEffect(
    () =>
      watchPublicWorks((result) => {
        if (!result.failed) setWorks(result.works);
        setFailed(result.failed);
      }),
    [],
  );
  const [user, setUser] = useState(null);
  const inbox = useInbox(user?.id);
  const [participant, setParticipant] = useState(null);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) setParticipant(null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const uid = user?.id;
  useEffect(() => {
    if (!uid) return;
    let revision = 0;
    async function refresh() {
      const request = ++revision;
      const {data, error} = await supabase.from("lab_availability")
        .select("profile_id").eq("profile_id", uid).maybeSingle();
      if (revision === request) setParticipant(error ? null : data?.profile_id ?? null);
    }
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("aw-lab-availability") : null;
    if (channel) channel.onmessage = refresh;
    const restore = event => { if (event.persisted) refresh(); };
    window.addEventListener("pageshow", restore);
    refresh();
    return () => {
      revision++;
      channel?.close();
      window.removeEventListener("pageshow", restore);
    };
  }, [uid]);

  const [active, setActive] = useState(null);
  const {controls, filtered, dates}=useWorkFilters(works);
  return (
    <div className="om">
      <div className="om-wrap">
        <header className="om-top">
          <h1>
            <svg
              width="27"
              height="27"
              viewBox="0 0 30 30"
              fill="#245e4e"
              aria-hidden="true"
            >
              <rect x="1" y="3" width="6" height="25" rx="1" />
              <rect x="9" y="3" width="6" height="25" rx="1" fill="#689a88" />
              <path d="M16 26L23 3l6 2-7 23Z" fill="#bb844a" />
              <path stroke="white" d="M2 9h4m4 13h4" />
            </svg>
            Ilmiy ombor
          </h1>
          <div className="om-account">
            <Bell inbox={inbox} />
            {uid && participant === uid && <Link href="/laboratoriya">
              Laboratoriya
              {inbox.unread.some(
                (n) => n.project && !n.deleted && !n.published,
              ) && <i className="awDot" />}
            </Link>}
            <Link href={user ? "/dashboard" : "/login"} className="om-solid">
              {user ? "Hisob" : "Kirish"}
            </Link>
          </div>
        </header>
        {controls}
        <main>
          {failed && (
            <p role="alert">Ishlarni yuklab bo‘lmadi. Qayta urinib ko‘ring.</p>
          )}
          {!failed && !filtered.length && <p>Hujjat topilmadi</p>}
          {filtered.map(({ w, facets }) => (
            <button
              className="om-row"
              key={w.id}
              aria-haspopup="dialog"
              onClick={(e) => {
                setActive({ w, facets, row: e.currentTarget });
              }}
            >
              <strong className="om-title">{w.title}</strong>
              {facets[1].length > 0 && (
                <span className="om-names">{facets[1].join(", ")}</span>
              )}
            </button>
          ))}
        </main>
        {active && (
          <DocumentCard
            {...active}
            year={dates[normalizeDoi(active.w.doi)]}
            dismiss={() => setActive(null)}
          />
        )}
      </div>
    </div>
  );
}
function DocumentCard({ w, facets, row, year, dismiss }) {
  const dialog = useRef(null),
    close = useRef(null);
  const [profiles, setProfiles] = useState([]);
  const [links, setLinks] = useState([]);
  useEffect(() => {
    let live = true;
    directory().then(({ data }) => {
      if (live && data) setProfiles(data);
    });
    supabase
      .from("work_authors")
      .select("position,name,profile_id")
      .eq("work_id", w.id)
      .order("position")
      .then(({ data }) => {
        if (live && data) setLinks(linkedAuthors(data));
      });
    return () => {
      live = false;
    };
  }, [w.id]);
  const authors = links.length ? links : facets[1].map((name) => ({ name }));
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
      window.removeEventListener("resize", resize);
      animations.forEach((a) => a.cancel());
      row.style.opacity = "";
      d.close();
      root.style.paddingRight = prev;
      row.focus({ preventScroll: true });
    };
  }, [row]);
  const url = doiUrl(w.doi);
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
            {[facets[0][0], w.journal, year].filter(Boolean).join(" · ")}
            {url && (
              <a href={url} rel="noopener noreferrer" target="_blank">
                DOI {normalizeDoi(w.doi)}
              </a>
            )}
          </div>
          <div className="om-tools">
            {!url && w.file_url && (
              <button
                aria-label="Hujjatni ko‘rish"
                onClick={async () => {
                  try {
                    await openWorkFile(w.file_url, w.file_name);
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
