"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { type ExportJob, type Period, monthsOf, newestExports, periodLabel, yearsBetween } from "@/lib/export-period";
import { type PushState, pushState } from "@/lib/push-client";
import { monthLabel } from "@/lib/spending";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ALL = "all";
const busy = (j: ExportJob) => j.status === "waiting" || j.status === "working";

function size(bytes: number): string {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

const MADE = new Intl.DateTimeFormat("en-MY", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
/** "28 Dec, 11:50 pm": what was bought later isn't in the file */
const madeAt = (iso: string) => MADE.format(new Date(iso));

/**
 * Pick a year and month and ask for the file. It's made on the server, so this page can be left:
 * a notification says when it's ready, and it stays here for a week. While the page is open it
 * keeps asking how far it is.
 */
export function ExportPanel({ initial, householdId, households, first, current }: {
  initial: ExportJob[];
  householdId: string;
  /** household id -> name: files of the other ones are listed too */
  households: Record<string, string>;
  /** first and last month there can be anything in (yyyy-mm) */
  first: string;
  current: string;
}) {
  const [year, setYear] = useState(current.slice(0, 4));
  const [month, setMonth] = useState(current);
  const [jobs, setJobs] = useState(initial);
  const [asking, setAsking] = useState(false);
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => { pushState().then(setPush); }, []);

  const period: Period = year === ALL ? ALL : month === ALL ? year : month;
  const making = jobs.some(busy);
  const running = jobs.some((j) => busy(j) && j.household_id === householdId && j.period === period);

  function pickYear(y: string) {
    setYear(y);
    // keep the month when that year has it
    const same = `${y}-${month.slice(5)}`;
    setMonth(y !== ALL && month !== ALL && monthsOf(y, first, current).includes(same) ? same : ALL);
  }

  const latest = useRef(jobs);
  useEffect(() => { latest.current = jobs; }, [jobs]);
  useEffect(() => {
    if (!making) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    async function check() {
      try {
        const res = await fetch("/api/export", { cache: "no-store" });
        if (live && res.ok) {
          const { exports } = (await res.json()) as { exports: ExportJob[] };
          for (const j of exports) {
            if (busy(j) || !latest.current.some((o) => o.id === j.id && busy(o))) continue;
            if (j.status === "ready") toast.success(`${periodLabel(j.period)} is ready to save`);
            else toast.error(`Couldn't make the file for ${periodLabel(j.period)}`);
          }
          setJobs(exports);
        }
      } catch {
        // no signal: ask again
      }
      if (live) timer = setTimeout(check, Date.now() - started < 20_000 ? 1500 : 5000);
    }
    timer = setTimeout(check, 1000);
    return () => { live = false; clearTimeout(timer); };
  }, [making]);

  async function ask(p: Period) {
    setAsking(true);
    try {
      const res = await fetch("/api/export", {
        method: "POST", body: JSON.stringify({ period: p }), headers: { "content-type": "application/json" },
      });
      const body = (await res.json().catch(() => null)) as { export?: ExportJob | null; error?: string } | null;
      const job = body?.export;
      if (!res.ok) toast.error(body?.error ?? "Couldn't start the export. Try again.");
      else if (job) {
        setJobs((cur) => [job, ...cur.filter((j) => j.id !== job.id)]);
      }
    } catch {
      toast.error("Couldn't start the export. Check your connection and try again.");
    } finally {
      setAsking(false);
    }
  }

  return (
    <>
      <section className="bg-card space-y-4 rounded-xl border p-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="export-year">Year</Label>
            <NativeSelect id="export-year" className="w-full" value={year} onChange={(e) => pickYear(e.target.value)}>
              <NativeSelectOption value={ALL}>All years</NativeSelectOption>
              {yearsBetween(first, current).map((y) => <NativeSelectOption key={y} value={y}>{y}</NativeSelectOption>)}
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="export-month">Month</Label>
            <NativeSelect id="export-month" className="w-full" value={month} disabled={year === ALL} onChange={(e) => setMonth(e.target.value)}>
              <NativeSelectOption value={ALL}>All months</NativeSelectOption>
              {year !== ALL && monthsOf(year, first, current).map((m) => (
                <NativeSelectOption key={m} value={m}>{monthLabel(m, "full")}</NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
        <Button size="lg" className="w-full" disabled={asking || running} onClick={() => ask(period)}>
          {asking || running ? <><Loader2 className="animate-spin" /> Making the file…</>
            : <><FileSpreadsheet /> Export {period === ALL ? "everything" : periodLabel(period)}</>}
        </Button>
        {making && push && (
          <p role="status" className="text-muted-foreground text-sm">
            {push === "on" ? "You can leave this page. You'll get a notification when it's ready."
              : <>You can leave this page and come back for the file. <Link href="/settings/notifications" className="text-foreground underline underline-offset-4">Turn on notifications</Link> to be told when it&apos;s ready.</>}
          </p>
        )}
      </section>

      {jobs.length > 0 && (
        <section aria-label="Your files">
          <h2 className="text-muted-foreground mb-1.5 px-1 text-xs font-medium uppercase tracking-wider">Your files</h2>
          <ul className="bg-card divide-y overflow-hidden rounded-xl border">
            {newestExports(jobs).map((j) => (
              <li key={j.id} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{periodLabel(j.period)}</span>
                  {/* server and phone may write the time slightly differently ("pm" / "PM") */}
                  <span className="text-muted-foreground block truncate text-sm" suppressHydrationWarning>
                    {[
                      j.household_id !== householdId && households[j.household_id],
                      busy(j) ? "Making the file…" : j.status === "failed" ? "Couldn't be made"
                        : `${madeAt(j.created_at)} · ${size(j.bytes ?? 0)}`,
                    ].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {busy(j) ? <Loader2 className="text-muted-foreground size-5 shrink-0 animate-spin" aria-hidden />
                  : j.status === "ready" ? <SaveButton job={j} />
                  // made again from the household on screen, so only offered for that one
                  : j.household_id === householdId && (
                    <Button variant="outline" size="sm" disabled={asking} onClick={() => ask(j.period)}><RotateCcw /> Try again</Button>
                  )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/**
 * Hands the file over: on a phone through the share sheet (Save to Files, Mail, Numbers), since
 * an app on the Home Screen has no downloads list; elsewhere as a download.
 */
function SaveButton({ job }: { job: ExportJob }) {
  const [loading, setLoading] = useState(false);
  /** fetched, but the phone wants a fresh tap before it opens the share sheet */
  const [fetched, setFetched] = useState<File | null>(null);

  function download(href: string, name: string) {
    const a = Object.assign(document.createElement("a"), { href, download: name });
    document.body.append(a);
    a.click();
    a.remove();
  }

  async function share(file: File) {
    try {
      await navigator.share({ files: [file] });
      setFetched(null);
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      if (name === "AbortError") return setFetched(null); // closed the share sheet
      if (name === "NotAllowedError" && !fetched) return setFetched(file); // took too long since the tap
      const url = URL.createObjectURL(file);
      download(url, file.name);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setFetched(null);
    }
  }

  async function save() {
    if (fetched) return share(fetched);
    setLoading(true);
    try {
      const res = await fetch(`/api/export/${job.id}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const { url, name } = (await res.json()) as { url: string; name: string };
      const phone = window.matchMedia("(pointer: coarse)").matches;
      if (!phone || !navigator.canShare?.({ files: [new File([], name, { type: XLSX })] })) return download(url, name);
      const file = await fetch(url);
      if (!file.ok) throw new Error(String(file.status));
      await share(new File([await file.blob()], name, { type: XLSX }));
    } catch {
      toast.error("Couldn't get the file. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button variant="outline" size="sm" className="shrink-0" disabled={loading} onClick={save}
      aria-label={`${fetched ? "Tap to save" : "Save"} ${periodLabel(job.period)}`}>
      {loading ? <Loader2 className="animate-spin" /> : <Download />} {fetched ? "Tap to save" : "Save"}
    </Button>
  );
}
