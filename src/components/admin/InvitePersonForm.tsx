"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { FIELD } from "./form-styles";

/**
 * Gives a person access to a customer. Roles that see only chosen locations
 * are left to the customer's own admins, who know which ones; this form
 * covers the roles that need no scoping.
 */
export function InvitePersonForm({
  organizationId,
  vendors,
}: {
  organizationId: string;
  vendors: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("PORTFOLIO_ADMIN");
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiFetch<{ emailSent: boolean }>(
        `/api/v1/admin/organizations/${organizationId}/invitations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            name: name || null,
            role,
            vendorId: role === "VENDOR" ? vendorId : null,
          }),
        },
      );
      setMessage({
        ok: true,
        text: res.emailSent
          ? `Invitation sent to ${email}.`
          : `Invitation created for ${email}, but the email could not be sent. Use Resend from the customer's team page.`,
      });
      setEmail("");
      setName("");
      router.refresh();
    } catch (err) {
      setMessage({
        ok: false,
        text:
          err instanceof ApiClientError ? err.message : "Something went wrong",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Give someone access"
        subtitle="They receive an email to set a password. The link works once, for seven days."
      />
      <CardBody>
        <form
          onSubmit={submit}
          className="grid grid-cols-1 gap-3 md:grid-cols-2"
        >
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={FIELD}
            placeholder="Email"
          />
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={FIELD}
            placeholder="Name (optional)"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className={FIELD}
          >
            <option value="PORTFOLIO_ADMIN">
              Portfolio Admin — manages everything for this customer
            </option>
            <option value="OWNER">
              Owner — as above, plus billing and ownership
            </option>
            <option value="VIEWER">Viewer — read-only</option>
            <option value="VENDOR" disabled={vendors.length === 0}>
              Vendor — capture work only
              {vendors.length === 0 ? " (assign a vendor first)" : ""}
            </option>
          </select>
          {role === "VENDOR" ? (
            <select
              value={vendorId}
              onChange={(e) => setVendorId(e.target.value)}
              className={FIELD}
            >
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          ) : (
            <span />
          )}
          <div className="md:col-span-2">
            <Button type="submit" disabled={busy || !email}>
              {busy ? "Sending..." : "Send invitation"}
            </Button>
          </div>
          {message ? (
            <p
              className={`md:col-span-2 text-sm ${message.ok ? "text-green-700" : "text-red-600"}`}
            >
              {message.text}
            </p>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}
