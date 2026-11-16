import { motion } from "framer-motion";
import { Link } from "wouter";
import { ArrowRight, Home, Building, Banknote, Landmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HARD_MONEY_GUIDES } from "@/content/hardMoneyGuides";

const fadeIn = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6 } }
};

export default function Services() {
  const services = [
    {
      icon: Home,
      title: "Long Term Mortgages",
      subtitle: "For primary residences and traditional purchases",
      desc: "Explore Conventional, FHA, VA, and USDA programs with fixed or adjustable structures for primary residences, subject to eligibility, underwriting, and lender availability.",
      features: ["Fixed and Adjustable Rates", "First-time buyer programs", "Jumbo loans may be available"],
      link: "/long-term-application",
      guides: undefined
    },
    {
      icon: Banknote,
      title: "Short Term / Bridge Loans",
      subtitle: "Flexible capital for property strategies",
      desc: "Bridge financing may support fix-and-flips, renovations, or auction purchases, with structure and terms determined by the property, program, and underwriting.",
      features: ["Short-term structures", "Interest-only options may be available", "Flexible underwriting"],
      link: "/short-term-application",
      guides: undefined
    },
    {
      icon: Landmark,
      title: "Refinancing",
      subtitle: "Optimize your existing debt",
      desc: "Review whether refinancing could change your loan term, payment structure, or access to home equity. Approval, savings, and future availability are not guaranteed. Payments may change, and closing costs, insurance, taxes, and other charges vary.",
      features: ["Rate-and-term options", "Cash-out options", "Streamline options may be available"],
      link: "/contact",
      guides: undefined
    },
    {
      icon: Building,
      title: "Investment Property Loans",
      subtitle: "For real-estate portfolio planning",
      desc: "Real-estate financing options for investors may consider property cash flow, including DSCR, along with applicable lender and program requirements.",
      features: ["DSCR rental purchase and refinance review", "Portfolio financing may be available", "Multi-family properties may qualify"],
      link: "/dscr-loans",
      guides: undefined
    },
    {
      icon: Banknote,
      title: "Hard Money Loans",
      subtitle: "Business-purpose asset-based capital",
      desc: "Specialized short-term bridge financing secured by real estate that may suit investors seeking flexible, asset-based structures and business-purpose underwriting.",
      features: ["Asset-based underwriting", "For purchases and renovations", "Business purpose only"],
      link: "/hard-money-loans",
      guides: HARD_MONEY_GUIDES
    }
  ];

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <section className="bg-primary py-24 text-white">
        <div className="container mx-auto px-4 text-center">
          <motion.h1 
            initial="hidden" animate="visible" variants={fadeIn}
            className="font-serif text-4xl md:text-6xl font-bold mb-6"
          >
            Loan Programs
          </motion.h1>
          <motion.p 
            initial="hidden" animate="visible" variants={fadeIn} transition={{ delay: 0.1 }}
            className="text-xl text-primary-foreground/80 max-w-2xl mx-auto"
          >
            Mortgage and real-estate financing options for California borrowers, shaped around your goals and subject to eligibility and underwriting.
          </motion.p>
          <p className="text-sm text-primary-foreground/70 max-w-2xl mx-auto mt-4">
            Rates, terms, program availability, and approval are not guaranteed. Each request is subject to underwriting, lender requirements, and applicable licensing rules.
          </p>
        </div>
      </section>

      <section className="py-20">
        <div className="container mx-auto px-4 max-w-6xl">
          <p className="text-sm text-muted-foreground max-w-3xl mx-auto mb-10 text-center">
            1stNMB is a California mortgage and real-estate financing broker. Investment-property financing outside California may be available through eligible lending partners, subject to property and lender state licensing, underwriting, and program requirements.
          </p>
          <div className="grid md:grid-cols-2 gap-8">
            {services.map((service, i) => (
              <motion.div 
                key={i}
                initial="hidden" whileInView="visible" viewport={{ once: true }}
                variants={{ hidden: { opacity: 0, y: 20 }, visible: { opacity: 1, y: 0, transition: { delay: i * 0.1 } } }}
                className="bg-white rounded-xl border border-border shadow-sm p-8 flex flex-col h-full"
              >
                <div className="w-14 h-14 bg-primary/5 rounded-xl flex items-center justify-center mb-6">
                  <service.icon className="h-7 w-7 text-primary" />
                </div>
                <h2 className="font-serif text-2xl font-bold text-primary mb-2">{service.title}</h2>
                <h3 className="text-accent font-medium mb-4">{service.subtitle}</h3>
                <p className="text-muted-foreground leading-relaxed mb-6 flex-grow">{service.desc}</p>
                
                <ul className="space-y-2 mb-8">
                  {service.features.map((feature, j) => (
                    <li key={j} className="flex items-center text-sm font-medium text-slate-700">
                      <div className="w-1.5 h-1.5 rounded-full bg-accent mr-3" />
                      {feature}
                    </li>
                  ))}
                </ul>

                {service.guides && (
                  <div className="mb-8 border-t border-border pt-5">
                    <p className="mb-3 text-sm font-semibold text-primary">
                      Explore hard-money guides
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {service.guides.map((guide) => (
                        <Link
                          key={guide.slug}
                          href={`/hard-money-loans/${guide.slug}`}
                          className="text-sm text-muted-foreground underline decoration-accent underline-offset-2 hover:text-primary"
                        >
                          {guide.h1}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                <Link href={service.link}>
                  <Button variant="outline" className="w-full justify-between group hover:bg-primary hover:text-white transition-colors">
                    Start Process
                    <ArrowRight className="h-4 w-4 opacity-70 group-hover:opacity-100" />
                  </Button>
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}