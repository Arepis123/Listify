import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // everything except static assets
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon|manifest.webmanifest|sw\\.js|.*\\.(?:png|jpg|jpeg|svg|webp)$).*)",
  ],
};
