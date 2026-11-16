import { motion } from "framer-motion";
import { ArrowRight, Building, Hammer, Banknote, Briefcase } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { HARD_MONEY_GUIDES, HARD_MONEY_SCOPE_NOTICE } from "@/content/hardMoneyGuides";

const fadeIn = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6 } }
};

const staggerContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1 }
  }
};

export default function HardMoneyLoans() {
  return (
    <div className="flex flex-col min-h-screen bg-gray-50 pb-24">
      {/* Hero Section */}
      <section className="relative py-24 bg-primary text-white overflow-hidden">
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat opacity-20"
          style={{ backgroundImage: 'url("/images/hero.png")' }}
          role="img"
          aria-label="Commercial and residential real estate properties"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-primary via-primary/95 to-primary/80" />
        
        <div className="container mx-auto px-4 relative z-10 text-center md:text-left">
          <motion.div 
            initial="hidden" animate="visible" variants={staggerContainer}
            className="max-w-3xl space-y-6"
          >
            <motion.h1 variants={fadeIn} className="font-serif text-4xl md:text-5xl lg:text-6xl font-bold leading-tight">
              Business-Purpose Hard Money & Bridge Financing
            </motion.h1>
            
            <motion.p variants={fadeIn} className="text-lg md:text-xl text-primary-foreground/80 max-w-2xl leading-relaxed">
              1stNMB is a California mortgage and real-estate financing broker—not a bank or direct lender. We help real-estate investors explore business-purpose hard-money and bridge financing for investment-property acquisitions, refinances, and renovations.
            </motion.p>
            
            <motion.div variants={fadeIn} className="flex flex-col sm:flex-row gap-4 pt-4">
              <Link href="/hard-money-inquiry">
                <Button size="lg" className="text-lg h-14 px-8 w-full sm:w-auto shadow-xl bg-accent text-primary hover:bg-accent/90 transition-transform hover:scale-105">
                  Submit an Inquiry
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </Link>
            </motion.div>
             <motion.p variants={fadeIn} className="text-xs leading-relaxed text-primary-foreground/70 max-w-2xl">
               California availability is subject to property, lender, state licensing, and underwriting requirements. No guaranteed approval, funding, or timing; this is not an offer or commitment.
             </motion.p>
          </motion.div>
        </div>
      </section>

      {/* Overview Section */}
      <section className="py-20">
        <div className="container mx-auto px-4 max-w-5xl text-center">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn} className="mb-16">
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-primary mb-6">What is a Hard Money Loan?</h2>
            <p className="text-lg text-muted-foreground leading-relaxed max-w-3xl mx-auto">
              Hard money loans are specialized, short-term financing instruments secured by real estate. Unlike traditional mortgages that focus heavily on the borrower's personal income and credit history, hard money loans are primarily considered based on the value and potential of the underlying asset. These business-purpose loans may fit defined real-estate investment scenarios, subject to lender criteria and underwriting.
            </p>
          </motion.div>

          <div className="grid md:grid-cols-3 gap-8 text-left">
            {[
               { icon: Building, title: "Asset-Based Underwriting", desc: "Eligible lenders may consider the property's value, equity, and project economics alongside applicable lending criteria." },
               { icon: Briefcase, title: "Business Purpose Only", desc: "For commercial and investment activities, such as purchasing rentals, fix-and-flip projects, or stabilizing commercial properties." },
               { icon: Hammer, title: "Renovation & Construction", desc: "May be considered for properties that require repairs or improvements before stabilization, leasing, or sale." }
            ].map((feature, i) => (
              <motion.div 
                key={i}
                initial="hidden" whileInView="visible" viewport={{ once: true }}
                variants={{ hidden: { opacity: 0, y: 20 }, visible: { opacity: 1, y: 0, transition: { delay: i * 0.1 } } }}
                className="bg-white p-8 rounded-xl shadow-sm border border-border/50"
              >
                <div className="w-12 h-12 bg-primary/5 rounded-lg flex items-center justify-center mb-6">
                  <feature.icon className="h-6 w-6 text-primary" />
                </div>
                <h3 className="font-serif text-xl font-bold mb-3">{feature.title}</h3>
                <p className="text-muted-foreground leading-relaxed">{feature.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Guide Hub Section */}
      <section className="py-20 bg-muted/30">
        <div className="container mx-auto max-w-6xl px-4">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true }}
            variants={fadeIn}
            className="mx-auto mb-12 max-w-3xl text-center"
          >
            <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-accent">
              Investor guide hub
            </p>
            <h2 className="font-serif text-3xl font-bold text-primary md:text-4xl">
              Practical guides for your financing conversation
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
              Explore distinct guides for purchases, transitions, renovations, commercial
              property, liens, and refinance planning. Each guide explains what a lender may
              review, questions to ask, process considerations, risks, and alternatives.
            </p>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              {HARD_MONEY_SCOPE_NOTICE}
            </p>
          </motion.div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {HARD_MONEY_GUIDES.map((guide, i) => (
              <motion.div
                key={guide.slug}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true }}
                variants={{
                  hidden: { opacity: 0, y: 20 },
                  visible: {
                    opacity: 1,
                    y: 0,
                    transition: { delay: i * 0.06 },
                  },
                }}
                className="flex h-full flex-col rounded-xl border border-border bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
              >
                <h3 className="font-serif text-xl font-bold text-primary">{guide.h1}</h3>
                <p className="mt-3 flex-grow text-sm leading-relaxed text-muted-foreground">
                  {guide.description}
                </p>
                <Link
                  href={`/hard-money-loans/${guide.slug}`}
                  className="mt-6 inline-flex items-center font-semibold text-primary hover:text-accent"
                >
                  Read the guide
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Common Uses Section */}
      <section className="py-20 bg-white border-y border-border">
        <div className="container mx-auto px-4 max-w-5xl">
          <motion.div 
            initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn}
            className="mb-12 text-center"
          >
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-primary mb-4">Common Scenarios</h2>
             <p className="text-lg text-muted-foreground">Potential financing scenarios for real-estate investment plans.</p>
          </motion.div>

          <div className="grid md:grid-cols-2 gap-8">
            <motion.div 
              initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn}
              className="flex gap-4"
            >
              <div className="flex-shrink-0 mt-1">
                <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center">
                  <Banknote className="h-5 w-5 text-primary" />
                </div>
              </div>
              <div>
                <h3 className="font-bold text-lg text-primary mb-2">Acquisition (Purchase)</h3>
                <p className="text-muted-foreground">Explore financing for investment-property acquisitions where the scenario and a lender's criteria may align.</p>
              </div>
            </motion.div>

            <motion.div 
              initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn}
              className="flex gap-4"
            >
              <div className="flex-shrink-0 mt-1">
                <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center">
                  <Building className="h-5 w-5 text-primary" />
                </div>
              </div>
              <div>
                <h3 className="font-bold text-lg text-primary mb-2">Bridge & Refinance</h3>
                <p className="text-muted-foreground">Existing equity may be part of a refinance or bridge-financing discussion for other projects, maturing short-term debt, or property stabilization.</p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24">
        <div className="container mx-auto px-4 text-center">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn} className="max-w-2xl mx-auto space-y-8 bg-primary rounded-3xl p-10 md:p-16 text-white shadow-xl">
            <h2 className="font-serif text-3xl md:text-4xl font-bold">Ready to discuss your scenario?</h2>
            <p className="text-lg text-primary-foreground/80">Submit an initial inquiry with basic details about your request. 1stNMB can review the information case by case and discuss whether an eligible lending partner may be a fit.</p>
            <div className="pt-4">
              <Link href="/hard-money-inquiry">
                <Button size="lg" className="text-lg h-14 px-8 w-full sm:w-auto bg-accent text-primary hover:bg-accent/90 shadow-lg">
                  Start Your Inquiry
                </Button>
              </Link>
              <p className="mt-4 text-xs leading-relaxed text-primary-foreground/70">
                Subject to underwriting, eligibility, lender approval, rates, terms, and availability, which vary. No guaranteed approval, funding, or timing; this is not an offer or commitment.
              </p>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
}
