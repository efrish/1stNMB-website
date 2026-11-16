import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronUp, Search, Filter, FileText, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { 
  CrmStatusBadge, 
  DeliveryChannelDetails
} from "./Admin";
import { parseAdminInquiriesResponse, type ContactInquiry } from "./AdminContactDeliveries.logic";

function ContactInquiryRow({ inquiry }: { inquiry: ContactInquiry }) {
  const [expanded, setExpanded] = useState(false);

  // Safely parse date, fallback if invalid
  const d = new Date(inquiry.createdAt);
  const date = Number.isNaN(d.getTime()) ? "Invalid Date" : d.toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit",
  });

  const topicLabel = inquiry.topic ? inquiry.topic.charAt(0).toUpperCase() + inquiry.topic.slice(1).replace("-", " ") : "Unknown";

  return (
    <>
      <tr className="hover:bg-muted/40 transition-colors">
        <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">{date}</td>
        <td className="px-4 py-3 font-medium text-primary font-mono text-xs whitespace-nowrap">
          {inquiry.reference}
        </td>
        <td className="px-4 py-3">
          <span className="text-xs font-semibold px-2 py-1 rounded-full bg-slate-100 text-slate-700">
            {topicLabel}
          </span>
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-2">
            <CrmStatusBadge status={inquiry.crmStatus} />
          </div>
        </td>
        <td className="px-4 py-3 text-muted-foreground">
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-label="Toggle details"
            className="p-1 rounded hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </td>
      </tr>
      <AnimatePresence>
        {expanded && (
          <tr>
            <td colSpan={5} className="px-4 pb-4 bg-muted/20">
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-3 p-3 rounded-lg border border-border/50 bg-white text-xs space-y-3">
                  <div className="grid gap-2 md:grid-cols-3">
                    <DeliveryChannelDetails
                      label="CRM"
                      status={inquiry.crmStatus}
                      attempts={inquiry.crmAttempts}
                      lastAttemptAt={null}
                      error={inquiry.crmError ?? null}
                      crm
                    />
                    <DeliveryChannelDetails
                      label="Visitor receipt email"
                      status={inquiry.borrowerEmailStatus}
                      attempts={inquiry.borrowerEmailAttempts}
                      lastAttemptAt={null}
                      error={null}
                    />
                    <DeliveryChannelDetails
                      label="Team notification email"
                      status={inquiry.notificationEmailStatus}
                      attempts={inquiry.notificationEmailAttempts}
                      lastAttemptAt={null}
                      error={null}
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

export function AdminContactDeliveries({ password }: { password: string }) {
  const [inquiries, setInquiries] = useState<ContactInquiry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchInquiries = async (bg = false) => {
    if (!bg) setLoading(true);
    try {
      const res = await fetch("/api/admin/contact-inquiries", {
        headers: { Authorization: `Bearer ${password}` },
      });
      if (res.ok) {
        const data = await res.json();
        const parsed = parseAdminInquiriesResponse(data);
        if (parsed.success) {
          setInquiries(parsed.data.items);
          setErrorMsg(null);
        } else {
          if (!bg) setErrorMsg("Invalid response format received from server.");
          if (!inquiries) setInquiries(null); // explicitly null
        }
      } else {
        if (!bg) setErrorMsg("Failed to fetch contact inquiries.");
      }
    } catch {
      if (!bg) setErrorMsg("Network error fetching inquiries.");
    } finally {
      if (!bg) setLoading(false);
    }
  };

  useEffect(() => {
    fetchInquiries();
    const interval = setInterval(() => fetchInquiries(true), 30000);
    return () => clearInterval(interval);
  }, [password]);

  const safeInquiries = inquiries || [];
  
  const filtered = safeInquiries.filter((iq) => {
    const matchesFilter = filter === "all" || iq.topic === filter;
    const matchesSearch = !search || iq.reference.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const topics = Array.from(new Set(safeInquiries.map(iq => iq.topic))).filter(Boolean);

  return (
    <div className="space-y-6">
      {errorMsg && (
        <Alert variant="destructive" role="alert">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white rounded-xl p-5 shadow-sm border border-border/50"
        >
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm text-muted-foreground">Total Inquiries</p>
            <FileText className="h-5 w-5 text-primary" />
          </div>
          <p className="text-3xl font-bold text-primary">{safeInquiries.length}</p>
        </motion.div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-xl shadow-sm border border-border/50 p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by reference..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <button
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              filter === "all"
                ? "bg-primary text-white"
                : "bg-muted text-muted-foreground hover:bg-muted/70"
            }`}
          >
            All
          </button>
          {topics.map((t) => (
            <button
              key={t}
              onClick={() => setFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors capitalize ${
                filter === t
                  ? "bg-primary text-white"
                  : "bg-muted text-muted-foreground hover:bg-muted/70"
              }`}
            >
              {t.replace("-", " ")}
            </button>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={() => fetchInquiries(false)}>
          Refresh
        </Button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl shadow-sm border border-border/50 overflow-hidden">
        {loading ? (
          <div className="py-20 text-center text-muted-foreground">Loading inquiries...</div>
        ) : inquiries === null ? (
          <div className="py-20 text-center text-muted-foreground">
            Data could not be loaded.
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-20 text-center text-muted-foreground">
            {search || filter !== "all" ? "No inquiries match your filter." : "No inquiries yet."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-muted/50 border-b border-border">
                <tr>
                  {["Date", "Reference", "Topic", "CRM", ""].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {filtered.map((iq) => (
                  <ContactInquiryRow key={iq.reference} inquiry={iq} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
