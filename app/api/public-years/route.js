import { fetchPublicWorks } from "../../lib/publicWorks";
import { doiApiPath, normalizeDoi } from "../../lib/works";

// Only look up already public identifiers. Never infer dates from upload time.
export async function GET() {
  const { works, failed } = await fetchPublicWorks();
  if (failed) return Response.json({}, { status: 503 });
  const ids = [
    ...new Set(
      works.map((w) => normalizeDoi(w.doi)).filter((id) => doiApiPath(id)),
    ),
  ];
  const years = {};
  const deadline = AbortSignal.timeout(6500);
  // Request batches to avoid one metadata request per publication.
  while (ids.length && !deadline.aborted) {
    const group = ids.splice(0, 15);
    try {
      const params = new URLSearchParams({
        filter: group.map((id) => "doi:" + id).join(","),
        rows: "15",
      });
      const res = await fetch("https://api.crossref.org/works?" + params, {
        next: { revalidate: 604800 },
        signal: deadline,
      });
      if (!res.ok) break;
      for (const item of (await res.json()).message.items) {
        const id = normalizeDoi(item.DOI);
        const year = (item.published ||
          item["published-print"] ||
          item["published-online"] ||
          item.issued)?.["date-parts"]?.[0]?.[0];
        if (
          group.includes(id) &&
          Number.isInteger(year) &&
          year > 999 &&
          year < 10000
        )
          years[id] = String(year);
      }
    } catch {
      break;
    }
  }
  return Response.json(years, {
    headers: { "Cache-Control": "private, max-age=300" },
  });
}
