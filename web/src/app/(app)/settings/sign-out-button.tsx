"use client";

import { signOut } from "../../actions";
import { clearOfflineData } from "@/components/service-worker";
import { Button } from "@/components/ui/button";

export function SignOutButton() {
  return (
    <form action={async () => { await clearOfflineData(); await signOut(); }}>
      <Button variant="outline" className="w-full">Sign out</Button>
    </form>
  );
}
