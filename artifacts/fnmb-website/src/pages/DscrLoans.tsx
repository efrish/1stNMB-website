import { motion } from "framer-motion";
import { ArrowRight, Building2, CheckCircle2, Home, Phone, RefreshCcw, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import {
  COMPANY_PHONE_DISPLAY,
  COMPANY_PHONE_HREF,
  DSCR_CONTACT_HREF,
} from "@/content/guideOffers";

const fadeIn = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6 } },
};

const uses = [
  {
    icon: Home,
    title: "Rental purchase",
    desc: "Acquiring a non-owner-occupied rental where the property's expected rent is part of the qualifying picture.",
  },
  {
    icon: RefreshCcw,
    title: "Rate-and-term refinance",
    desc: "Replacing existing financing on a leased rental to change the loan structure or move out of short-term debt.",
  },
  {
    icon: Building2,
    title: "Cash-out refinance",
    desc: "Reviewing whether equity in a stabilized rental may be accessed, subject to lender limits and property cash flow.",
  },
];

const reviewed = [
  "Gross monthly rent from current leases, or market rent from the appraisal when a lender allows it.",
  "The full monthly housing payment: principal, interest, property taxes, hazard insurance, and any HOA dues or flood insurance.",
  "The resulting coverage ratio, and the minimum each lender and program requires.",
  "Credit history, reserves, property type, condition, appraisal, title, and the borrower's real-estate experience.",
  "Entity or individual vesting, and confirmation that the property is not the borrower's residence.",
];

const faqs = [
  {
    q: "Is a DSCR loan the same as a hard-money loan?",
    a: "No. Hard-money and bridge financing are usually short-term and centered on the asset and exit plan, often during acquisition or renovation. DSCR financing is typically a longer-term option for rental property where the property's rental income is a central part of qualifying.",
  },
  {
    q: "Does DSCR mean my income is not reviewed at all?",
    a: "Many DSCR programs place primary weight on property cash flow rather than personal income documentation, but they are not no-documentation loans. Lenders still review credit, reserves, leases or appraised market rent, the property, and other requirements that vary by program.",
  },
  {
    q: "What ratio do I need?",
    a: "There is no single answer. Minimum ratios, and how a ratio below 1.00 is treated, differ by lender and program and may affect eligibility and terms. A review compares your figures with current lender requirements.",
  },
  {
    q: "Can I use DSCR financing for the home I live in?",
    a: "No. DSCR financing is for non-owner-occupied investment property. For a primary residence, explore our long-term mortgage options instead.",
  },
];

export default function DscrLoans() {
  return (
    <article className="min-h-screen bg-gray-50 pb-24">
      <section className="relative overflow-hidden bg-primary py-20 text-white md:py-24">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-15"
          style={{ backgroundImage: 'url("/images/hero.png")' }}
          role="img"
          aria-label="California rental property"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-primary via-primary/95 to-primary/80" />
        <div className="container relative z-10 mx-auto px-4">
          <motion.div initial="hidden" animate="visible" variants={fadeIn} className="max-w-4xl">
            <nav aria-label="Breadcrumb" className="mb-8 text-sm text-primary-foreground/75">
              <ol className="flex flex-wrap items-center gap-2">
                <li>
                  <Link href="/" className="hover:text-accent">Home</Link>
                </li>
                <li aria-hidden="true">/</li>
                <li aria-current="page" className="text-primary-foreground">DSCR Loans</li>
              </ol>
            </nav>
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-accent">
              Rental property financing
            </p>
            <h1 className="font-serif text-4xl font-bold leading-tight md:text-5xl lg:text-6xl">
              DSCR Loans for Rental Property Purchases and Refinances
            </h1>
            <p className="mt-6 max-w-3xl text-lg leading-relaxed text-primary-foreground/85 md:text-xl">
              A debt service coverage ratio loan looks first at whether a rental property's income
              can carry its own payment. 1stNMB helps investors organize the numbers and review
              options with eligible lenders.
            </p>
            <div className="mt-8 flex flex-col gap-4 sm:flex-row">
              <Link href={DSCR_CONTACT_HREF}>
                <Button
                  size="lg"
                  className="h-14 w-full bg-accent px-8 text-lg text-primary shadow-xl transition-transform hover:scale-[1.02] hover:bg-accent/90 sm:w-auto"
                >
                  Request a DSCR Review
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </Link>
              <a href={COMPANY_PHONE_HREF}>
                <Button
                  size="lg"
                  variant="outline"
                  className="h-14 w-full border-white/30 bg-white/10 px-8 text-lg text-white hover:bg-white/15 sm:w-auto"
                >
                  <Phone className="mr-2 h-5 w-5" />
                  {COMPANY_PHONE_DISPLAY}
                </Button>
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4">
        <section className="relative z-10 mx-auto -mt-8 max-w-5xl rounded-2xl border border-border bg-white p-6 shadow-lg md:p-8">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">How the ratio works</p>
          <div className="mt-4 grid gap-6 md:grid-cols-[auto_1fr] md:items-center">
            <div className="rounded-xl bg-primary px-6 py-5 text-center text-white">
              <p className="font-serif text-lg">DSCR =</p>
              <p className="mt-1 text-sm">Monthly rent</p>
              <div className="mx-auto my-1 h-px w-full bg-accent" />
              <p className="text-sm">Monthly PITIA</p>
            </div>
            <p className="leading-relaxed text-muted-foreground">
              PITIA is principal, interest, taxes, insurance, and association dues. A ratio above
              1.00 means the rent the lender counts exceeds that payment; below 1.00 means it falls
              short. Lenders set their own minimums and decide which rent figure to use, so the
              same property can be treated differently from one program to the next.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-5xl py-16 md:py-20">
          <h2 className="font-serif text-3xl font-bold text-primary md:text-4xl">Where DSCR financing may fit</h2>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {uses.map((u, i) => (
              <motion.div
                key={u.title}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                variants={{ hidden: { opacity: 0, y: 20 }, visible: { opacity: 1, y: 0, transition: { delay: i * 0.1 } } }}
                className="rounded-2xl border border-border bg-white p-6 shadow-sm"
              >
                <u.icon className="h-7 w-7 text-accent" />
                <h3 className="mt-4 font-serif text-xl font-bold text-primary">{u.title}</h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{u.desc}</p>
              </motion.div>
            ))}
          </div>
        </section>

        <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1.3fr_1fr]">
          <section className="rounded-2xl border border-border bg-white p-7 shadow-sm md:p-8">
            <h2 className="font-serif text-2xl font-bold text-primary md:text-3xl">What lenders typically review</h2>
            <ul className="mt-6 space-y-4">
              {reviewed.map((r) => (
                <li key={r} className="flex items-start gap-3 leading-relaxed text-slate-700">
                  <CheckCircle2 className="mt-1 h-5 w-5 flex-shrink-0 text-accent" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-2xl bg-primary/5 p-7 md:p-8">
            <h2 className="font-serif text-2xl font-bold text-primary">DSCR or hard money?</h2>
            <p className="mt-4 leading-relaxed text-slate-700">
              DSCR is generally for a property that is rented or rent-ready. If the property needs
              substantial renovation or the plan is to resell, a short-term business-purpose loan
              may be the more relevant conversation.
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <Link
                href="/hard-money-loans/hard-money-vs-dscr"
                className="inline-flex items-center gap-2 font-semibold text-primary underline decoration-accent decoration-2 underline-offset-4 hover:text-accent"
              >
                Read the hard money vs. DSCR guide
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/hard-money-loans/fix-and-flip-financing"
                className="inline-flex items-center gap-2 font-semibold text-primary underline decoration-accent decoration-2 underline-offset-4 hover:text-accent"
              >
                Fix-and-flip financing guide
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </section>
        </div>

        <section className="mx-auto max-w-5xl py-16 md:py-20">
          <h2 className="font-serif text-3xl font-bold text-primary md:text-4xl">Common questions</h2>
          <div className="mt-8 space-y-4">
            {faqs.map((f) => (
              <details key={f.q} className="group rounded-xl border border-border bg-white p-5 shadow-sm">
                <summary className="cursor-pointer list-none pr-8 font-semibold text-primary marker:hidden">
                  <span className="relative block">
                    {f.q}
                    <span aria-hidden="true" className="absolute right-0 top-0 text-2xl font-normal leading-none text-accent transition-transform group-open:rotate-45">+</span>
                  </span>
                </summary>
                <p className="mt-4 max-w-4xl leading-relaxed text-muted-foreground">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-5xl">
          <div className="rounded-3xl bg-primary p-8 text-white shadow-xl md:p-12">
            <div className="mb-5 flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-accent" />
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">Start a rental review</p>
            </div>
            <h2 className="max-w-3xl font-serif text-3xl font-bold md:text-4xl">
              Bring the address, the rent, and the payment. We will help sort the rest.
            </h2>
            <p className="mt-5 max-w-3xl text-lg leading-relaxed text-primary-foreground/80">
              Share whether this is a purchase or refinance, current or expected rent, taxes,
              insurance, any HOA dues, and existing financing.
            </p>
            <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
              <Link href={DSCR_CONTACT_HREF}>
                <Button size="lg" className="h-14 w-full bg-accent px-8 text-lg text-primary hover:bg-accent/90 sm:w-auto">
                  Request a DSCR Review
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </Link>
              <a
                href={COMPANY_PHONE_HREF}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 font-semibold text-white underline decoration-accent decoration-2 underline-offset-4 hover:text-accent"
              >
                <Phone className="h-5 w-5" />
                Call {COMPANY_PHONE_DISPLAY}
              </a>
            </div>
            <p className="mt-6 text-sm leading-relaxed text-primary-foreground/70">
              Pacific Inter Capital Investment Solutions, Inc., dba First Nationwide Mortgage
              Bankers (1stNMB), is a California mortgage and real-estate financing broker, not a
              bank or direct lender. California DRE 01875449, NMLS 327221. Edward Frish, DRE
              01252271, NMLS 1345213. All financing is subject to property, lender, state,
              licensing, underwriting, eligibility, rates, terms, and availability. This page is
              not an offer or commitment to lend.
            </p>
          </div>
        </section>
      </div>
    </article>
  );
}
