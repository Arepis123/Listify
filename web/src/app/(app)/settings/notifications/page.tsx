import { NotificationsDetail } from "../notifications-card";
import { Subpage, SubpageHeader } from "../menu";

export default function NotificationsPage() {
  return (
    <Subpage>
      <SubpageHeader title="Notifications"
        description="A receipt takes a few minutes to read. Get notified on this device when it's ready to review, or if it couldn't be read. Covers everyone's receipts in this household." />
      <NotificationsDetail />
    </Subpage>
  );
}
