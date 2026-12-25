import { Bell } from "lucide-react";
import { IconButton } from "@makola/ui";
import styles from "./admin.module.css";

/**
 * Notifications, between the app switcher and the account (UI_UX §4.2). There are none
 * yet: the bell says so, with no dot or number. The browser's own popover closes it on
 * Escape or a click elsewhere and hands the focus back.
 */
export function NotificationsBell() {
  return (
    <>
      <IconButton label="Notifications" icon={<Bell aria-hidden="true" />} popoverTarget="admin-notifications" />
      <section id="admin-notifications" popover="auto" className={styles.bellPanel} aria-label="Notifications">
        <h2>Notifications</h2>
        <p>Coming soon</p>
      </section>
    </>
  );
}
