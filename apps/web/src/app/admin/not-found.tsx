import { NotFound } from "@/components/not-found/NotFound";

/** notFound() inside the admin app (an unknown product, dish or id). */
export default function AdminNotFound() {
  return <NotFound app="admin" />;
}
