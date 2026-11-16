import React from "react";
import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Phone, ShieldCheck } from "lucide-react";
import { Link, useParams } from "wouter";
import { Button } from "@/components/ui/button";
import NotFound from "@/pages/not-found";
import {
  HARD_MONEY_GUIDE_BY_SLUG,
  HARD_MONEY_LIEN_NOTE,
  HARD_MONEY_PROPERTY_NOTE,
  HARD_MONEY_REVIEW_NOTE,
  HARD_MONEY_SCOPE_NOTICE,
} from "@/content/hardMoneyGuides";
import {
  COMPANY_PHONE_HREF,
  DSCR_COMPARISON_SLUG,
  DSCR_CONTACT_HREF,
  DSCR_PAGE_PATH,
  GUIDE_OFFERS,
} from "@/content/guideOffers";

const fadeIn = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6 } },
};

export default function HardMoneyGuide() {
  const { slug } = useParams<{ slug: string }>();
  const guide = slug ? HARD_MONEY_GUIDE_BY_SLUG[slug] : undefined;

  if (!guide) {
    return <NotFound />;
  }

  const offer = GUIDE_OFFERS[guide.slug];
  const inquiryHref = offer ? offer.href : "/hard-money-inquiry";

  return (
    <article className="min-h-screen bg-gray-50 pb-24">
      <section className="relative overflow-hidden bg-primary py-20 text-white md:py-24">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-15"
          style={{ backgroundImage: 'url("/images/hero.png")' }}
          role="img"
          aria-label="California investment real estate"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-primary via-primary/95 to-primary/80" />
        <div className="container relative z-10 mx-auto px-4">
          <motion.div
            initial="hidden"
            animate="visible"
            variants={fadeIn}
            className="max-w-4xl"
          >
            <nav aria-label="Breadcrumb" className="mb-8 text-sm text-primary-foreground/75">
              <ol className="flex flex-wrap items-center gap-2">
                <li>
                  <Link href="/" className="hover:text-accent">
                    Home
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li>
                  <Link href="/hard-money-loans" className="hover:text-accent">
                    Hard Money Loans
                  </Link>
                </li>
                <li aria-hidden="true">/</li>
                <li aria-current="page" className="text-primary-foreground">
                  {guide.h1}
                </li>
              </ol>
            </nav>
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-accent">
              Business-purpose California guide
            </p>
            <h1 className="font-serif text-4xl font-bold leading-tight md:text-5xl lg:text-6xl">
              {guide.h1}
            </h1>
            <p className="mt-6 max-w-3xl text-lg leading-relaxed text-primary-foreground/85 md:text-xl">
              {guide.description}
            </p>
            <div className="mt-8 flex flex-col gap-4 sm:flex-row">
              <Link href={inquiryHref}>
                <Button
                  size="lg"
                  className="h-14 w-full bg-accent px-8 text-lg text-primary shadow-xl transition-transform hover:scale-[1.02] hover:bg-accent/90 sm:w-auto"
                >
                  {offer ? offer.ctaLabel : "Discuss Your Scenario"}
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
                  (818) 371-1665
                </Button>
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4">
        <section className="relative z-10 mx-auto -mt-8 max-w-5xl rounded-2xl border border-border bg-white p-6 shadow-lg md:p-8">
          <div className="flex items-start gap-4">
            <ShieldCheck className="mt-1 h-6 w-6 flex-shrink-0 text-primary" />
            <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p>{HARD_MONEY_SCOPE_NOTICE}</p>
              <p>{HARD_MONEY_REVIEW_NOTE}</p>
              <p>{HARD_MONEY_LIEN_NOTE}</p>
              <p>{HARD_MONEY_PROPERTY_NOTE}</p>
            </div>
          </div>
        </section>

        {offer && (
          <section
            data-testid="guide-offer-summary"
            aria-labelledby="guide-offer-title"
            className="mx-auto mt-10 max-w-5xl overflow-hidden rounded-2xl border border-accent/40 bg-white shadow-sm"
          >
            <div className="grid md:grid-cols-[1fr_auto]">
              <div className="p-6 md:p-8">
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">
                  {offer.eyebrow}
                </p>
                <h2
                  id="guide-offer-title"
                  className="mt-3 font-serif text-2xl font-bold text-primary md:text-3xl"
                >
                  {offer.title}
                </h2>
                <ul className="mt-5 space-y-3">
                  {offer.points.map((point) => (
                    <li key={point} className="flex items-start gap-3 leading-relaxed text-slate-700">
                      <CheckCircle2 className="mt-1 h-5 w-5 flex-shrink-0 text-accent" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-5 text-sm text-muted-foreground">
                  No rate, amount, leverage, timeline, or approval is implied. Terms come only from
                  an eligible lender after full review.
                </p>
              </div>
              <div className="flex flex-col justify-center gap-3 border-t border-border bg-primary/5 p-6 md:border-l md:border-t-0 md:p-8">
                <Link href={offer.href}>
                  <Button
                    size="lg"
                    className="h-14 w-full bg-primary px-8 text-lg text-white hover:bg-primary/90"
                  >
                    {offer.ctaLabel}
                    <ArrowRight className="ml-2 h-5 w-5" />
                  </Button>
                </Link>
                <a
                  href={COMPANY_PHONE_HREF}
                  className="inline-flex min-h-11 items-center justify-center gap-2 font-semibold text-primary hover:text-accent"
                >
                  <Phone className="h-4 w-4" />
                  Or call (818) 371-1665
                </a>
              </div>
            </div>
          </section>
        )}

        {guide.slug === DSCR_COMPARISON_SLUG && (
          <section
            data-testid="dscr-comparison-callout"
            className="mx-auto mt-10 flex max-w-5xl flex-col gap-5 rounded-2xl border border-accent/40 bg-white p-6 shadow-sm md:flex-row md:items-center md:justify-between md:p-8"
          >
            <div className="max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">
                Holding a stabilized rental?
              </p>
              <p className="mt-2 leading-relaxed text-slate-700">
                If the property is leased or ready to rent and the goal is a longer-term purchase
                or refinance, review how DSCR financing looks at rental cash flow.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href={DSCR_PAGE_PATH}>
                <Button size="lg" variant="outline" className="h-12 w-full border-primary text-primary sm:w-auto">
                  DSCR loan overview
                </Button>
              </Link>
              <Link href={DSCR_CONTACT_HREF}>
                <Button size="lg" className="h-12 w-full bg-primary text-white hover:bg-primary/90 sm:w-auto">
                  Request a DSCR Review
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>
          </section>
        )}

        <section className="mx-auto max-w-5xl py-16 md:py-20">
          <div className="max-w-4xl space-y-5">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">
              Guide summary
            </p>
            {guide.summary.map((paragraph) => (
              <p key={paragraph} className="text-lg leading-relaxed text-muted-foreground">
                {paragraph}
              </p>
            ))}
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-2">
          <GuideSection section={guide.fit} />
          <GuideSection section={guide.reviewed} />
          <GuideSection section={guide.questions} />
          <GuideSection section={guide.process} />
          <GuideSection section={guide.tradeoffs} />
          <GuideSection section={guide.alternatives} />
        </div>

        <section className="mx-auto max-w-5xl py-16 md:py-20">
          <div className="mb-8 max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">
              Common questions
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold text-primary md:text-4xl">
              Questions investors often ask
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
              These concise answers describe the scope of this guide. A property, lender,
              state, licensing, and underwriting review is still required for any specific
              request.
            </p>
          </div>
          <div className="space-y-4">
            {guide.faqs.map((faq) => (
              <details
                key={faq.question}
                className="group rounded-xl border border-border bg-white p-5 shadow-sm"
              >
                <summary className="cursor-pointer list-none pr-8 font-semibold text-primary marker:hidden">
                  <span className="relative block">
                    {faq.question}
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-0 text-2xl font-normal leading-none text-accent transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </span>
                </summary>
                <p className="mt-4 max-w-4xl leading-relaxed text-muted-foreground">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-5xl border-t border-border py-16 md:py-20">
          <div className="mb-8">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">
              Continue exploring
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold text-primary md:text-4xl">
              Related hard-money guides
            </h2>
            <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground">
              Compare adjacent transaction types and prepare a more complete business-purpose
              financing conversation.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {guide.relatedSlugs.map((relatedSlug) => {
              const relatedGuide = HARD_MONEY_GUIDE_BY_SLUG[relatedSlug];
              if (!relatedGuide) return null;

              return (
                <Link
                  key={relatedGuide.slug}
                  href={`/hard-money-loans/${relatedGuide.slug}`}
                  className="group rounded-xl border border-border bg-white p-5 shadow-sm transition-colors hover:border-accent"
                >
                  <span className="flex items-start justify-between gap-4">
                    <span>
                      <span className="block font-serif text-xl font-bold text-primary">
                        {relatedGuide.h1}
                      </span>
                      <span className="mt-2 block text-sm leading-relaxed text-muted-foreground">
                        {relatedGuide.description}
                      </span>
                    </span>
                    <ArrowRight className="mt-1 h-5 w-5 flex-shrink-0 text-accent transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="mx-auto max-w-5xl">
          <div className="rounded-3xl bg-primary p-8 text-white shadow-xl md:p-12">
            <div className="max-w-3xl">
              <div className="mb-5 flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 text-accent" />
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">
                  Start a case-by-case review
                </p>
              </div>
              <h2 className="font-serif text-3xl font-bold md:text-4xl">
                Have a California investment-property scenario to discuss?
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-primary-foreground/80">
                Share the property, business purpose, requested use, existing financing, and
                intended exit through the hard-money inquiry. 1stNMB can help organize the
                conversation with an eligible lender or lending partner when the transaction
                requirements align.
              </p>
              <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
                <Link href={inquiryHref}>
                  <Button
                    size="lg"
                    className="h-14 w-full bg-accent px-8 text-lg text-primary hover:bg-accent/90 sm:w-auto"
                  >
                    {offer ? offer.ctaLabel : "Submit an Inquiry"}
                    <ArrowRight className="ml-2 h-5 w-5" />
                  </Button>
                </Link>
                <a
                  href={COMPANY_PHONE_HREF}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 font-semibold text-white underline decoration-accent decoration-2 underline-offset-4 hover:text-accent"
                >
                  <Phone className="h-5 w-5" />
                  Call (818) 371-1665
                </a>
              </div>
              <p className="mt-6 text-sm leading-relaxed text-primary-foreground/70">
                1stNMB is a California mortgage and real-estate financing broker, not a bank or
                direct lender. Any option is subject to property, lender, state, licensing,
                underwriting, eligibility, rates, terms, and availability. This page is not an
                offer or commitment.
              </p>
              <p className="mt-4 text-sm leading-relaxed text-primary-foreground/75">
                Questions about your scenario?{" "}
                <Link
                  href="/about"
                  className="font-semibold text-white underline decoration-accent decoration-2 underline-offset-4 hover:text-accent"
                >
                  Meet Edward Frish, President / Broker / Owner
                </Link>
                .
              </p>
            </div>
          </div>
        </section>
      </div>
    </article>
  );
}

function GuideSection({
  section,
}: {
  section: {
    heading: string;
    intro: string;
    bullets: string[];
  };
}) {
  return (
    <motion.section
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: "-80px" }}
      variants={fadeIn}
      className="rounded-2xl border border-border bg-white p-7 shadow-sm md:p-8"
    >
      <h2 className="font-serif text-2xl font-bold text-primary md:text-3xl">
        {section.heading}
      </h2>
      <p className="mt-4 leading-relaxed text-muted-foreground">{section.intro}</p>
      <ul className="mt-6 space-y-4">
        {section.bullets.map((bullet) => (
          <li key={bullet} className="flex items-start gap-3 leading-relaxed text-slate-700">
            <CheckCircle2 className="mt-1 h-5 w-5 flex-shrink-0 text-accent" />
            <span>{bullet}</span>
          </li>
        ))}
      </ul>
    </motion.section>
  );
}