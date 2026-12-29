"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { showHousehold } from "../../actions";

/**
 * A notification about another household than the one this phone is showing: show that one, since
 * a budget or spending added on the page goes to the household being shown.
 */
export function OpenHousehold({ id, name, next }: { id: string; name: string; next: string }) {
  const router = useRouter();
  useEffect(() => {
    showHousehold(id)
      .then(() => toast(`Now showing ${name}`, { id: "household" }))
      .catch(() => toast.error(`Couldn't open ${name}. Check your connection and try again.`, { id: "household" }))
      .finally(() => router.replace(next));
  }, [id, name, next, router]);
  return (
    <main className="text-muted-foreground flex items-center justify-center gap-2 px-4 pt-24 text-sm" role="status">
      <Loader2 className="size-4 animate-spin" /> Opening {name}…
    </main>
  );
}
