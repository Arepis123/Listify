"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

/** Opened a list that no longer exists (e.g. from an older notification): say so, once. */
export function GoneNotice() {
  const router = useRouter();
  useEffect(() => {
    toast.info("That grocery list has been deleted.", { id: "list-gone" });
    router.replace("/", { scroll: false }); // so a refresh doesn't say it again
  }, [router]);
  return null;
}
