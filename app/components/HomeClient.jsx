"use client";
import { watchPublicWorks } from "../lib/publicWorks";
import Bell, { useInbox } from "../components/Notifications";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import Link from "next/link";
import DocumentRow from "./DocumentRow";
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

  const {controls, filtered}=useWorkFilters(works);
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
          {filtered.map(({w,facets})=><DocumentRow key={w.id} w={w} facets={facets}/>)}
        </main>
      </div>
    </div>
  );
}
