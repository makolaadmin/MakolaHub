// Email templates for notify-outbox (ADR-053). Plain, readable HTML plus a text part.
// Everything shown comes from private.notification_view, never from the outbox payload.

export interface Notification {
  id: string;
  kind: string;
  recipient: string;
  order: {
    order_ref: string;
    display_number: string;
    contact_name: string | null;
    placed_at: string;
    total_cents: number;
    payment_status: string;
    channel?: string;
  };
  location: { name: string; address: string; phone: string | null; timezone: string };
  groups: Array<{
    label: string;
    division: string;
    division_code: string;
    method: string;
    status: string;
    scheduled_for: string | null;
    ready_at: string | null;
    collect_by: string | null;
    prep_minutes_max: number;
    collection_deadline_minutes: number;
    released_at?: string | null;
    alert_minutes?: number | null;
    items: Array<{ name: string; variant_name: string | null; quantity: number; line_subtotal_cents: number }>;
  }>;
}

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function phone(e164: string | null): string | null {
  if (!e164) return null;
  const us = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : e164;
}

export function renderEmail(n: Notification, siteUrl: string): { subject: string; text: string; html: string } | null {
  if (n.kind === "kitchen_missed_order") return renderMissedOrder(n);
  if (n.kind === "payment_dispute") return renderPaymentDispute(n);
  const tz = n.location.timezone;
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const first = n.order.contact_name?.split(/\s+/)[0] ?? "there";
  const number = n.order.display_number;
  const group = n.groups[0];
  // One pickup for the whole order: when its slowest part is done (ADR-083).
  const prep = Math.max(0, ...n.groups.map((g) => g.prep_minutes_max)) || 30;
  const paid = n.order.payment_status === "paid";
  const link = siteUrl ? `${siteUrl.replace(/\/$/, "")}/orders/${encodeURIComponent(n.order.order_ref)}` : null;

  let subject: string;
  let lead: string;
  const facts: Array<[string, string]> = [["Order number", number]];
  if (n.kind === "order_confirmation") {
    subject = `Your Makola order ${number} is in`;
    lead = `Thank you, ${first}. We have your order and will start on it ${group?.scheduled_for ? "in time for your pickup" : "shortly"}.`;
    facts.push([
      "Pickup",
      group?.scheduled_for ? when.format(new Date(group.scheduled_for)) : `As soon as possible (about ${prep} min)`,
    ]);
  } else if (n.kind === "order_ready") {
    subject = `Order ${number} is ready for pickup`;
    lead = `Good news, ${first}: your order is ready.`;
  } else if (n.kind === "pickup_reminder") {
    subject = `Reminder: order ${number} is waiting for you`;
    lead = `${first}, your order is ready and waiting at ${n.location.name}.`;
  } else {
    return null;
  }
  facts.push(["Pick up at", `${n.location.name}, ${n.location.address}`]);
  if (group?.collect_by) {
    facts.push(["Please collect by", time.format(new Date(group.collect_by))]);
  }
  facts.push(["Payment", paid ? "Paid" : `${money(n.order.total_cents)} to pay at pickup`]);

  const deadline = group?.collection_deadline_minutes ?? 60;
  const policy = `Please collect your order within ${deadline} minutes of it being ready (or of your pickup time, if later). Orders not collected by then are cancelled.`;
  const contact = phone(n.location.phone);
  const items = n.groups.flatMap((g) => g.items);

  const text = [
    lead,
    "",
    ...facts.map(([k, v]) => `${k}: ${v}`),
    "",
    ...items.map(
      (i) =>
        `${Number(i.quantity)} × ${i.name}${i.variant_name && i.variant_name !== "Regular" ? ` (${i.variant_name})` : ""}  ${money(i.line_subtotal_cents)}`,
    ),
    "",
    policy,
    link ? `\nYour order: ${link}` : "",
    contact ? `Questions? Call ${n.location.name} at ${contact}.` : "",
  ].join("\n");

  const html = `<!doctype html><html><body style="margin:0;background:#f6f6f6;font-family:Arial,Helvetica,sans-serif;color:#1f2328">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dde1e5;border-radius:10px">
<tr><td style="padding:18px 24px;background:#b3261e;color:#ffffff;border-radius:10px 10px 0 0;font-size:18px;font-weight:bold">Makola Marketplace</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 16px;font-size:16px">${escape(lead)}</p>
<p style="margin:0 0 18px;font-size:44px;font-weight:bold;line-height:1">${escape(number)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;margin-bottom:18px">
${facts.map(([k, v]) => `<tr><td style="padding:3px 16px 3px 0;color:#656d75">${escape(k)}</td><td style="padding:3px 0;font-weight:bold">${escape(v)}</td></tr>`).join("")}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-top:1px solid #ebedf0">
${items
  .map(
    (i) =>
      `<tr><td style="padding:8px 0;border-bottom:1px solid #ebedf0">${Number(i.quantity)} × ${escape(i.name)}${i.variant_name && i.variant_name !== "Regular" ? ` <span style="color:#656d75">(${escape(i.variant_name)})</span>` : ""}</td><td align="right" style="padding:8px 0;border-bottom:1px solid #ebedf0">${money(i.line_subtotal_cents)}</td></tr>`,
  )
  .join("")}
</table>
<p style="margin:18px 0 0;padding:10px 12px;background:#fff4e0;border:1px solid #f1d49b;border-radius:8px;color:#8a5a00;font-size:13px">${escape(policy)}</p>
${link ? `<p style="margin:20px 0 0"><a href="${escape(link)}" style="display:inline-block;padding:12px 20px;background:#b3261e;color:#ffffff;border-radius:6px;font-weight:bold;text-decoration:none">View your order</a></p>` : ""}
${contact ? `<p style="margin:18px 0 0;color:#656d75;font-size:13px">Questions? Call ${escape(n.location.name)} at ${escape(contact)}.</p>` : ""}
</td></tr></table></td></tr></table></body></html>`;

  return { subject, text, html };
}

const CHANNELS: Record<string, string> = { online: "Online", pos: "Till", phone: "Phone" };

// Staff alert (ADR-061): an order reached the kitchen screens and nobody has accepted it.
// Items without prices and no customer policy text; the customer's name only, never contact details.
export function renderMissedOrder(
  n: Notification,
  now: Date = new Date(),
): { subject: string; text: string; html: string } {
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: n.location.timezone,
    hour: "numeric",
    minute: "2-digit",
  });
  const group = n.groups.find((g) => g.division_code === "kitchen") ?? n.groups[0];
  const number = n.order.display_number;
  const reached = group?.released_at ?? n.order.placed_at;
  const waited = Math.max(1, Math.round((now.getTime() - new Date(reached).getTime()) / 60000));
  const subject = `Order ${number} is waiting on the kitchen screens`;
  const lead = `Order ${number} has waited ${waited} minutes at ${n.location.name} without being accepted. Please check the kitchen screens.`;
  const facts: Array<[string, string]> = [
    ["Order number", number],
    ["Reached the kitchen", time.format(new Date(reached))],
    ["Channel", CHANNELS[n.order.channel ?? ""] ?? n.order.channel ?? "Online"],
  ];
  if (n.order.contact_name) facts.push(["Customer", n.order.contact_name]);
  if (group?.scheduled_for) facts.push(["Pickup time", time.format(new Date(group.scheduled_for))]);
  facts.push(["Location", n.location.name]);
  const items = group?.items ?? [];
  const label = (i: (typeof items)[number]) =>
    `${Number(i.quantity)} × ${i.name}${i.variant_name && i.variant_name !== "Regular" ? ` (${i.variant_name})` : ""}`;
  const note = `You get this because you are on the missed-order alert list for this Kitchen${group?.alert_minutes ? ` (after ${group.alert_minutes} minutes)` : ""}. A manager can change the list in Admin, Kitchen displays.`;

  const text = [lead, "", ...facts.map(([k, v]) => `${k}: ${v}`), "", ...items.map(label), "", note].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f6f6;font-family:Arial,Helvetica,sans-serif;color:#1f2328">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dde1e5;border-radius:10px">
<tr><td style="padding:18px 24px;background:#1f2328;color:#ffffff;border-radius:10px 10px 0 0;font-size:18px;font-weight:bold">Makola Kitchen · staff alert</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 16px;font-size:16px">${escape(lead)}</p>
<p style="margin:0 0 18px;font-size:44px;font-weight:bold;line-height:1">${escape(number)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;margin-bottom:18px">
${facts.map(([k, v]) => `<tr><td style="padding:3px 16px 3px 0;color:#656d75">${escape(k)}</td><td style="padding:3px 0;font-weight:bold">${escape(v)}</td></tr>`).join("")}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-top:1px solid #ebedf0">
${items.map((i) => `<tr><td style="padding:8px 0;border-bottom:1px solid #ebedf0">${escape(label(i))}</td></tr>`).join("")}
</table>
<p style="margin:18px 0 0;color:#656d75;font-size:13px">${escape(note)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

// Staff alert (ADR-074): a customer disputed an online card payment (a chargeback).
// The order only: the dispute's details are in Admin and the Stripe Dashboard.
export function renderPaymentDispute(n: Notification): { subject: string; text: string; html: string } {
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: n.location.timezone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const number = n.order.display_number;
  const subject = `Chargeback on order ${number}`;
  const lead = `A customer disputed the card payment for order ${number} at ${n.location.name}. Stripe has taken the amount back until the dispute is decided.`;
  const facts: Array<[string, string]> = [
    ["Order number", number],
    ["Placed", when.format(new Date(n.order.placed_at))],
    ["Order total", money(n.order.total_cents)],
    ["Location", n.location.name],
  ];
  const next =
    "Open the order in Admin to see the chargeback, then answer it in the Stripe Dashboard before its deadline.";
  const note =
    "You get this because you are on the missed-order alert list for this Kitchen. A manager can change the list in Admin, Kitchen displays.";
  const text = [lead, "", ...facts.map(([k, v]) => `${k}: ${v}`), "", next, "", note].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f6f6f6;font-family:Arial,Helvetica,sans-serif;color:#1f2328">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dde1e5;border-radius:10px">
<tr><td style="padding:18px 24px;background:#1f2328;color:#ffffff;border-radius:10px 10px 0 0;font-size:18px;font-weight:bold">Makola Kitchen · staff alert</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 16px;font-size:16px">${escape(lead)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;margin-bottom:18px">
${facts.map(([k, v]) => `<tr><td style="padding:3px 16px 3px 0;color:#656d75">${escape(k)}</td><td style="padding:3px 0;font-weight:bold">${escape(v)}</td></tr>`).join("")}
</table>
<p style="margin:0 0 16px;font-size:15px">${escape(next)}</p>
<p style="margin:18px 0 0;color:#656d75;font-size:13px">${escape(note)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}
