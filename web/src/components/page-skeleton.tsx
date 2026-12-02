import { Skeleton } from "@/components/ui/skeleton";

/**
 * Shown the moment a link is tapped, while the server prepares the page (loading.tsx files).
 * Without it nothing visibly happens until the whole page has arrived, which feels like lag on
 * a phone. Titles that never change are real text, so the page already "arrives".
 */
export function PageSkeleton({ title, eyebrow, back, rows = 5, hero, search }: {
  /** fixed page title; omitted for pages whose title comes from data (a list's name) */
  title?: string;
  /** small line above the title, e.g. the household name */
  eyebrow?: boolean;
  /** a back button before the title (list and receipt pages) */
  back?: boolean;
  rows?: number;
  /** a big card at the top (Spending total, receipt details) */
  hero?: boolean;
  /** a search / add box under the title */
  search?: boolean;
}) {
  return (
    <main className="px-4 pt-6" role="status" aria-label="Loading">
      <header className="mb-5 flex items-center gap-2">
        {back && <Skeleton className="-ml-1 size-8 shrink-0 rounded-full" />}
        <div className="min-w-0 flex-1 space-y-2">
          {eyebrow && <Skeleton className="h-4 w-28" />}
          {title ? <h1 className="text-2xl font-semibold tracking-tight">{title}</h1> : <Skeleton className="h-7 w-48" />}
        </div>
      </header>
      {search && <Skeleton className="mb-5 h-9 w-full rounded-lg" />}
      {hero && <Skeleton className="mb-5 h-40 w-full rounded-xl" />}
      <div className="bg-card divide-y overflow-hidden rounded-xl border">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4" style={{ width: `${70 - ((i * 13) % 35)}%` }} />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-4 w-14" />
          </div>
        ))}
      </div>
    </main>
  );
}
