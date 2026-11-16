import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LogIn,
  LogOut,
  Users,
  FileText,
  ChevronDown,
  ChevronUp,
  Search,
  Filter,
  RefreshCw,
  CheckCircle,
  XCircle,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface Application {
  id: number;
  type: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  data: Record<string, unknown>;
  submittedAt: string;
  publicReference: string | null;
  crmStatus: string;
  crmAttempts: number;
  crmLastAttemptAt: string | null;
  crmError: string | null;
  borrowerEmailStatus: string;
  borrowerEmailAttempts: number;
  borrowerEmailLastAttemptAt: string | null;
  borrowerEmailError: string | null;
  notificationEmailStatus: string;
  notificationEmailAttempts: number;
  notificationEmailLastAttemptAt: string | null;
  notificationEmailError: string | null;
}

const MANUAL_RESENDABLE_CRM_STATUSES = [
  "pending",
  "failed",
  "permanent_failed",
  "skipped",
] as const;

/**
 * These are the only statuses accepted by the backend's manual resend claim.
 * In particular, an ambiguous or in-flight POST must never be retried from
 * the dashboard because its receiver outcome is not known.
 */
export function isCrmResendEligible(status: string): boolean {
  return (MANUAL_RESENDABLE_CRM_STATUSES as readonly string[]).includes(status);
}

const CRM_STATUS_LABELS: Record<string, string> = {
  pending: "CRM pending",
  sending: "CRM sending",
  sent: "CRM sent",
  failed: "CRM failed",
  permanent_failed: "CRM permanently failed",
  ambiguous: "CRM outcome unknown",
  stuck: "CRM delivery stuck — review before resending",
  skipped: "CRM skipped (manual)",
};

const DELIVERY_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
  permanent_failed: "Permanently failed",
  ambiguous: "Outcome unknown",
  stuck: "Stuck — review before resending",
  skipped: "Skipped",
};

export function getCrmStatusLabel(status: string): string {
  return CRM_STATUS_LABELS[status] ?? "CRM status unknown";
}

export function getDeliveryStatusLabel(status: string): string {
  return DELIVERY_STATUS_LABELS[status] ?? "Status unknown";
}

export function formatDeliveryTimestamp(timestamp: string | null): string | null {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export type ResendFeedback = {
  kind: "success" | "failure";
  message: string;
};

/**
 * A resend response does not contain a complete persisted application row.
 * Keep the previous row until a safe GET refresh succeeds instead of
 * fabricating a status, attempt count, timestamp, or error code locally.
 */
export function getResendFeedback(
  requestCompleted: boolean,
  refreshSucceeded: boolean,
): ResendFeedback {
  if (requestCompleted) {
    return refreshSucceeded
      ? {
          kind: "success",
          message: "CRM resend completed; saved status reloaded.",
        }
      : {
          kind: "success",
          message: "CRM resend completed. Reload to verify the saved status.",
        };
  }

  return refreshSucceeded
    ? {
        kind: "failure",
        message:
          "CRM resend did not complete; outcome is unknown and status was reloaded from the server.",
      }
    : {
        kind: "failure",
        message:
          "CRM resend did not complete. Status is unchanged here and the outcome is unknown; reload to verify.",
      };
}

export function CrmStatusBadge({ status }: { status: string }) {
  const Icon =
    status === "sent" || status === "skipped"
      ? CheckCircle
      : status === "failed" || status === "permanent_failed"
        ? XCircle
        : status === "ambiguous" || status === "stuck"
          ? AlertTriangle
          : Clock;
  const colorClass =
    status === "sent"
      ? "bg-green-100 text-green-700"
      : status === "failed" || status === "permanent_failed"
        ? "bg-red-100 text-red-700"
        : status === "ambiguous" || status === "stuck"
          ? "bg-orange-100 text-orange-700"
          : status === "skipped"
            ? "bg-gray-100 text-gray-600"
            : status === "sending"
              ? "bg-blue-100 text-blue-700"
              : "bg-yellow-100 text-yellow-700";

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${colorClass}`}
      aria-label={getCrmStatusLabel(status)}
    >
      <Icon className="h-3 w-3" /> {getCrmStatusLabel(status)}
    </span>
  );
}

function LoginScreen({ onLogin }: { onLogin: (password: string) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/applications", {
        headers: { Authorization: `Bearer ${password}` },
      });
      if (res.ok) {
        onLogin(password);
      } else {
        setError("Incorrect password. Please try again.");
      }
    } catch {
      setError("Could not connect to server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-primary flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-2xl shadow-2xl p-10 w-full max-w-md"
      >
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 bg-primary rounded-xl flex items-center justify-center">
            <LogIn className="h-8 w-8 text-white" />
          </div>
        </div>
        <h1 className="font-serif text-2xl font-bold text-primary text-center mb-2">1stNMB Admin Dashboard</h1>
        <p className="text-muted-foreground text-center text-sm mb-2">Mortgage and real-estate financing broker in California</p>
        <p className="text-muted-foreground text-center text-xs mb-8">
          Pacific Inter Capital Investment Solutions, Inc., doing business as First Nationwide Mortgage Bankers.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            type="password"
            placeholder="Admin password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12 text-base"
            autoFocus
          />
          {error && <p className="text-red-500 text-sm">{error}</p>}
          <Button type="submit" className="w-full h-12 text-base" disabled={loading}>
            {loading ? "Signing in…" : "Sign In"}
          </Button>
        </form>
      </motion.div>
    </div>
  );
}

export function DeliveryChannelDetails({
  label,
  status,
  attempts,
  lastAttemptAt,
  error,
  crm = false,
}: {
  label: string;
  status: string;
  attempts: number;
  lastAttemptAt: string | null;
  error: string | null;
  crm?: boolean;
}) {
  const timestamp = formatDeliveryTimestamp(lastAttemptAt);
  return (
    <div className="rounded-lg border border-border/50 bg-muted/20 p-3 space-y-1">
      <p className="font-semibold text-muted-foreground uppercase tracking-wide">{label}</p>
      <p>
        <span className="text-muted-foreground">Status: </span>
        <span className="font-semibold text-primary">
          {crm ? getCrmStatusLabel(status) : getDeliveryStatusLabel(status)}
        </span>
      </p>
      <p>
        <span className="text-muted-foreground">Attempts: </span>
        <span className="font-semibold">
          {Number.isFinite(attempts) ? attempts : "Not recorded"}
        </span>
      </p>
      <p>
        <span className="text-muted-foreground">Last attempt: </span>
        <span className="font-semibold">{timestamp ?? "None recorded"}</span>
      </p>
      {error && (
        <p className="text-red-600 break-all">
          <span className="text-muted-foreground">Code: </span>
          {error}
        </p>
      )}
    </div>
  );
}

function ApplicationRow({
  app,
  password,
  onRefresh,
}: {
  app: Application;
  password: string;
  onRefresh: () => Promise<boolean>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendResult, setResendResult] = useState<ResendFeedback | null>(null);

  const date = new Date(app.submittedAt).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const typeLabel = app.type === "long-term" ? "Long-Term" : "Bridge Loan";
  const typeBadge = app.type === "long-term"
    ? "bg-blue-100 text-blue-700"
    : "bg-orange-100 text-orange-700";

  const handleResend = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setResending(true);
    setResendResult(null);
    let requestCompleted = false;

    try {
      const res = await fetch(`/api/admin/applications/${app.id}/resend-crm`, {
        method: "POST",
        headers: { Authorization: `Bearer ${password}` },
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean };
      requestCompleted = res.ok && json.success === true;
    } catch {
      // A network failure gives no authoritative delivery result. The row is
      // intentionally left untouched until the safe GET below completes.
    }

    const refreshSucceeded = await onRefresh().catch(() => false);
    const feedback = getResendFeedback(requestCompleted, refreshSucceeded);
    setResendResult(feedback);
    setResending(false);
    setTimeout(() => setResendResult(null), 5000);
  };

  return (
    <>
      <tr
        className="hover:bg-muted/40 cursor-pointer transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">{date}</td>
        <td className="px-4 py-3 font-medium text-primary whitespace-nowrap">
          {app.firstName} {app.lastName}
        </td>
        <td className="px-4 py-3 text-sm text-muted-foreground">{app.email}</td>
        <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">{app.phone}</td>
        <td className="px-4 py-3">
          <span className={`text-xs font-semibold px-2 py-1 rounded-full ${typeBadge}`}>
            {typeLabel}
          </span>
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <CrmStatusBadge status={app.crmStatus} />
            {isCrmResendEligible(app.crmStatus) && (
              <button
                onClick={handleResend}
                disabled={resending}
                type="button"
                title="Retry CRM delivery"
                aria-label="Retry CRM delivery"
                className="p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-primary disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} />
              </button>
            )}
            {resendResult && (
              <span
                className={`text-xs font-medium ${
                  resendResult.kind === "success" ? "text-green-600" : "text-red-600"
                }`}
                aria-live="polite"
              >
                {resendResult.message}
              </span>
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-muted-foreground">
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </td>
      </tr>
      <AnimatePresence>
        {expanded && (
          <tr>
            <td colSpan={7} className="px-4 pb-4 bg-muted/20">
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 pt-3">
                  {Object.entries(app.data as Record<string, string>).map(([key, val]) => (
                    <div key={key} className="bg-white rounded-lg p-3 border border-border/50">
                      <p className="text-xs text-muted-foreground mb-1">{key}</p>
                      <p className="text-sm font-semibold text-primary">{String(val)}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 p-3 rounded-lg border border-border/50 bg-white text-xs space-y-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="text-muted-foreground">Public reference:</span>
                    <span className="font-semibold font-mono text-primary">
                      {app.publicReference ?? "Not available on this record"}
                    </span>
                  </div>
                  <div className="grid gap-2 md:grid-cols-3">
                    <DeliveryChannelDetails
                      label="CRM"
                      status={app.crmStatus}
                      attempts={app.crmAttempts}
                      lastAttemptAt={app.crmLastAttemptAt}
                      error={app.crmError}
                      crm
                    />
                    <DeliveryChannelDetails
                      label="Borrower confirmation email"
                      status={app.borrowerEmailStatus}
                      attempts={app.borrowerEmailAttempts}
                      lastAttemptAt={app.borrowerEmailLastAttemptAt}
                      error={app.borrowerEmailError}
                    />
                    <DeliveryChannelDetails
                      label="Team notification email"
                      status={app.notificationEmailStatus}
                      attempts={app.notificationEmailAttempts}
                      lastAttemptAt={app.notificationEmailLastAttemptAt}
                      error={app.notificationEmailError}
                    />
                  </div>
                </div>
              </motion.div>
            </td>
          </tr>
        )}
      </AnimatePresence>
    </>
  );
}

import { AdminContactDeliveries } from "./AdminContactDeliveries";

export default function Admin() {
  const [password, setPassword] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"applications" | "contact-inquiries">("applications");
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "long-term" | "short-term">("all");

  const fetchApplications = async (
    pass: string,
    options: { background?: boolean } = {},
  ): Promise<boolean> => {
    if (!options.background) setLoading(true);
    try {
      const res = await fetch("/api/admin/applications", {
        headers: { Authorization: `Bearer ${pass}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setApplications(data);
          return true;
        }
      }
      return false;
    } catch {
      return false;
    } finally {
      if (!options.background) setLoading(false);
    }
  };

  const handleLogin = (pass: string) => {
    setPassword(pass);
    fetchApplications(pass);
  };

  useEffect(() => {
    if (password) {
      const interval = setInterval(() => fetchApplications(password), 30000);
      return () => clearInterval(interval);
    }
    return undefined;
  }, [password]);

  if (!password) return <LoginScreen onLogin={handleLogin} />;

  const filtered = applications.filter((a) => {
    const matchesFilter = filter === "all" || a.type === filter;
    const matchesSearch =
      !search ||
      `${a.firstName} ${a.lastName} ${a.email} ${a.phone}`.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const longTermCount = applications.filter((a) => a.type === "long-term").length;
  const shortTermCount = applications.filter((a) => a.type === "short-term").length;
  const crmAttentionCount = applications.filter(
    (a) => a.crmStatus !== "sent" && a.crmStatus !== "skipped",
  ).length;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-primary text-white px-6 py-4 flex items-center justify-between shadow-lg">
        <div>
           <h1 className="font-serif text-xl font-bold">1stNMB Admin</h1>
           <div className="flex items-center gap-6 mt-2">
            <button
              onClick={() => setActiveTab("applications")}
              className={`text-sm pb-1 font-medium border-b-2 transition-colors ${activeTab === "applications" ? "border-white text-white" : "border-transparent text-primary-foreground/70 hover:text-white"}`}
            >
              Applications
            </button>
            <button
              onClick={() => setActiveTab("contact-inquiries")}
              className={`text-sm pb-1 font-medium border-b-2 transition-colors ${activeTab === "contact-inquiries" ? "border-white text-white" : "border-transparent text-primary-foreground/70 hover:text-white"}`}
            >
              Contact Inquiries
            </button>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="text-white hover:bg-white/10"
          onClick={() => setPassword(null)}
        >
          <LogOut className="h-4 w-4 mr-2" /> Sign Out
        </Button>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
        {activeTab === "contact-inquiries" ? (
          <AdminContactDeliveries password={password} />
        ) : (
          <>
            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: "Total Applications", value: applications.length, icon: FileText, color: "text-primary" },
            { label: "Long-Term Mortgages", value: longTermCount, icon: Users, color: "text-blue-600" },
            { label: "Bridge / Short-Term", value: shortTermCount, icon: Users, color: "text-orange-600" },
            {
              label: "CRM Attention",
              value: crmAttentionCount,
              icon: crmAttentionCount > 0 ? XCircle : CheckCircle,
              color: crmAttentionCount > 0 ? "text-red-600" : "text-green-600",
            },
          ].map((stat, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
              className="bg-white rounded-xl p-5 shadow-sm border border-border/50"
            >
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm text-muted-foreground">{stat.label}</p>
                <stat.icon className={`h-5 w-5 ${stat.color}`} />
              </div>
              <p className={`text-3xl font-bold ${stat.color}`}>{stat.value}</p>
            </motion.div>
          ))}
        </div>

        {/* Filters & Search */}
        <div className="bg-white rounded-xl shadow-sm border border-border/50 p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, email, or phone…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex gap-2 items-center">
            <Filter className="h-4 w-4 text-muted-foreground" />
            {(["all", "long-term", "short-term"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  filter === f
                    ? "bg-primary text-white"
                    : "bg-muted text-muted-foreground hover:bg-muted/70"
                }`}
              >
                {f === "all" ? "All" : f === "long-term" ? "Long-Term" : "Bridge Loan"}
              </button>
            ))}
          </div>
          <Button size="sm" variant="outline" onClick={() => fetchApplications(password)}>
            Refresh
          </Button>
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl shadow-sm border border-border/50 overflow-hidden">
          {loading ? (
            <div className="py-20 text-center text-muted-foreground">Loading applications…</div>
          ) : filtered.length === 0 ? (
            <div className="py-20 text-center text-muted-foreground">
              {search || filter !== "all" ? "No applications match your filter." : "No applications yet."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-muted/50 border-b border-border">
                  <tr>
                    {["Date", "Name", "Email", "Phone", "Type", "CRM", ""].map((h) => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {filtered.map((app) => (
                    <ApplicationRow
                      key={app.id}
                      app={app}
                      password={password}
                      onRefresh={() => fetchApplications(password, { background: true })}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
}
