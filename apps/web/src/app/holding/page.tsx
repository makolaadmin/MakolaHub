import { APPS, getAppUrl } from "@makola/config";
import { Placeholder } from "@/components/placeholder/Placeholder";
import { getCurrentApp } from "@/lib/current-app";

const COPY = {
  landing: { title: "Makola Marketplace", body: "This page is not available yet." },
  kitchen: {
    title: "Makola Kitchen is opening soon",
    body: "Online ordering is not open yet. Until then, call us or visit the market.",
  },
  store: {
    title: "Makola Store is coming soon",
    body: "Online grocery shopping is not open yet. Until then, visit us in store.",
  },
  admin: { title: `${APPS.admin.label} is not open yet`, body: "Staff sign-in opens with the Kitchen launch." },
  pos: { title: `${APPS.pos.label} is not open yet`, body: "Staff sign-in opens with the Kitchen launch." },
} as const;

export default async function HoldingPage() {
  const app = await getCurrentApp();
  const { title, body } = COPY[app];
  return (
    <Placeholder title={title} body={body} link={{ href: getAppUrl("landing"), label: "Go to Makola Marketplace" }} />
  );
}
