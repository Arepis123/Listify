"use client";

import { signOut } from "../../actions";
import { clearOfflineData } from "@/components/service-worker";
import { disablePush } from "@/lib/push-client";
import { Button } from "@/components/ui/button";

export function SignOutButton() {
  return (
    // this device stops getting the household's notifications once nobody is signed in on it
    <form action={async () => { await disablePush(); await clearOfflineData(); await signOut(); }}>
      <Button variant="outline" className="w-full">Sign out</Button>
    </form>
  );
}
