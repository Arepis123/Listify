import { NotificationsDetail } from "../notifications-card";
import { Subpage, SubpageHeader } from "../menu";

export default function NotificationsPage() {
  return (
    <Subpage>
      <SubpageHeader title="Notifications"
        description="Choose what this device is told about. You're never notified about your own changes." />
      <NotificationsDetail />
    </Subpage>
  );
}
