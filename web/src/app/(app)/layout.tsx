import { requireHousehold } from "@/lib/household";
import { BottomNav } from "./nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireHousehold();
  return (
    <div className="mx-auto min-h-dvh max-w-xl pt-[env(safe-area-inset-top)] pb-[calc(5rem+env(safe-area-inset-bottom))]">
      {children}
      <BottomNav />
    </div>
  );
}
