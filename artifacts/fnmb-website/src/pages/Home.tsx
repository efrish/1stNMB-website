import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Building2, Shield, Clock, Users, ArrowUpRight } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { MortgageCalculator } from "@/components/calculator/MortgageCalculator";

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

export default function Home() {
  return (
    <div className="flex flex-col min-h-screen">
      {/* Hero Section */}
      <section className="relative min-h-[max(600px,85vh)] py-16 flex items-center justify-center overflow-hidden">
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: 'url("/images/hero.png")' }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-primary/95 via-primary/80 to-transparent" />
        
        <div className="container mx-auto px-4 relative z-10">
          <motion.div 
            initial="hidden" animate="visible" variants={staggerContainer}
            className="max-w-3xl space-y-6"
          >
            <motion.div variants={fadeIn} className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent/20 border border-accent/30 text-accent font-medium text-sm">
              <Shield className="h-4 w-4" />
              <span>1stNMB Mortgage &amp; Real-Estate Financing Broker</span>
            </motion.div>
            
            <motion.h1 variants={fadeIn} className="font-serif text-5xl md:text-6xl lg:text-7xl font-bold text-white leading-[1.1]">
              Your Path to Home Ownership Starts Here.
            </motion.h1>
            
            <motion.p variants={fadeIn} className="text-xl text-primary-foreground/80 max-w-2xl leading-relaxed">
              Mortgage and real-estate financing options shaped around your goals. Whether you're buying a home or investing in real estate, we can help you review available paths.
            </motion.p>
            
            <motion.div variants={fadeIn} className="flex flex-col sm:flex-row gap-4 pt-4">
              <Link href="/long-term-application">
                <Button size="lg" className="text-lg h-14 px-8 w-full sm:w-auto shadow-xl hover:scale-105 transition-transform">
                  Apply for a Mortgage
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </Link>
              <Link href="/services">
                <Button size="lg" variant="outline" className="text-lg h-14 px-8 w-full sm:w-auto bg-white/10 text-white border-white/20 hover:bg-white/20">
                  Explore Loan Options
                </Button>
              </Link>
            </motion.div>
            <motion.p variants={fadeIn} className="text-sm text-primary-foreground/70 max-w-2xl">
              Serving California borrowers with mortgage and real-estate financing guidance. Programs, rates, terms, and eligibility are subject to underwriting and lender availability; an application does not guarantee approval or create a commitment.
            </motion.p>
          </motion.div>
        </div>
      </section>

      {/* Trust Signals Section */}
      <section className="py-12 bg-white border-b">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center divide-x divide-border">
            <div className="space-y-2">
              <div className="text-2xl md:text-4xl font-bold text-primary font-serif">Purchase</div>
              <div className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Home financing</div>
            </div>
            <div className="space-y-2">
              <div className="text-2xl md:text-4xl font-bold text-primary font-serif">Refinance</div>
              <div className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Mortgage options</div>
            </div>
            <div className="space-y-2">
              <div className="text-2xl md:text-4xl font-bold text-primary font-serif">Investment</div>
              <div className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Property financing</div>
            </div>
            <div className="space-y-2">
              <div className="text-2xl md:text-4xl font-bold text-primary font-serif">Bridge</div>
              <div className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Business-purpose options</div>
            </div>
          </div>
        </div>
      </section>

      {/* Value Proposition */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4">
          <motion.div 
            initial="hidden" whileInView="visible" viewport={{ once: true, margin: "-100px" }} variants={fadeIn}
            className="text-center max-w-3xl mx-auto mb-16"
          >
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-primary mb-4">Why Choose 1stNMB?</h2>
            <p className="text-lg text-muted-foreground">We pair mortgage and real-estate financing guidance with a personal approach for California borrowers.</p>
          </motion.div>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              { icon: Shield, title: "Clear Guidance", desc: "Review financing paths with a team that can explain program considerations, documentation, and next steps." },
              { icon: Clock, title: "Structured Process", desc: "Move through an organized application and underwriting process with expectations set along the way." },
              { icon: Users, title: "Dedicated Advisors", desc: "Connect with a loan professional who can discuss your goals and the options that may fit your financial picture." }
            ].map((feature, i) => (
              <motion.div 
                key={i}
                initial="hidden" whileInView="visible" viewport={{ once: true }}
                variants={{ hidden: { opacity: 0, y: 20 }, visible: { opacity: 1, y: 0, transition: { delay: i * 0.1 } } }}
                className="bg-white p-8 rounded-xl shadow-sm border border-border/50 hover:shadow-md transition-shadow"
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

      {/* Core Services Overview */}
      <section className="py-24 bg-primary text-primary-foreground">
        <div className="container mx-auto px-4">
          <div className="flex flex-col md:flex-row justify-between items-end mb-16 gap-6">
            <div className="max-w-2xl">
              <h2 className="font-serif text-3xl md:text-4xl font-bold mb-4">Financing Options</h2>
              <p className="text-primary-foreground/80 text-lg">From a primary residence to an investment property, explore financing options that may fit your goals and property profile.</p>
              <p className="text-sm text-primary-foreground/70 mt-4">Programs, rates, terms, and eligibility depend on underwriting and lender availability. Investment-property financing outside California may be available through eligible lending partners, subject to property and lender state licensing, underwriting, and program requirements.</p>
            </div>
            <Link href="/services">
              <Button variant="outline" className="bg-transparent border-primary-foreground/20 text-primary-foreground hover:bg-primary-foreground/10">
                View All Services <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {[
              { title: "Long-Term Mortgages", desc: "Conventional, FHA, VA, and USDA programs with a range of rate and term options for primary residences, subject to eligibility and availability.", link: "/long-term-application" },
              { title: "Short-Term & Bridge", desc: "Flexible business-purpose financing for real-estate investors, renovations, and property purchases, subject to program guidelines and underwriting.", link: "/short-term-application" },
              { title: "Refinancing Options", desc: "Review whether a refinance could adjust your term, access equity, or change payment structure; approval, savings, and future availability are not guaranteed. Payments may change, and closing costs, insurance, taxes, and other charges vary.", link: "/services" },
              { title: "Investment Properties", desc: "DSCR and other real-estate financing options for investors, subject to property eligibility, lender requirements, and underwriting.", link: "/dscr-loans" }
            ].map((service, i) => (
              <Link href={service.link} key={i}>
                <motion.div 
                  initial="hidden" whileInView="visible" viewport={{ once: true }}
                  variants={{ hidden: { opacity: 0, x: -20 }, visible: { opacity: 1, x: 0, transition: { delay: i * 0.1 } } }}
                  className="group p-8 rounded-xl border border-primary-foreground/10 bg-primary-foreground/5 hover:bg-primary-foreground/10 transition-colors cursor-pointer h-full"
                >
                  <div className="flex justify-between items-start mb-4">
                    <Building2 className="h-8 w-8 text-accent" />
                    <ArrowUpRight className="h-5 w-5 text-primary-foreground/40 group-hover:text-accent transition-colors" />
                  </div>
                  <h3 className="font-serif text-2xl font-bold mb-3">{service.title}</h3>
                  <p className="text-primary-foreground/70 leading-relaxed">{service.desc}</p>
                </motion.div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Calculator Section */}
      <section className="py-24 bg-white">
        <div className="container mx-auto px-4">
          <div className="max-w-4xl mx-auto">
            <motion.div 
              initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn}
              className="text-center mb-12"
            >
              <h2 className="font-serif text-3xl md:text-4xl font-bold text-primary mb-4">Estimate Your Payments</h2>
              <p className="text-lg text-muted-foreground">Use our interactive calculator to project your monthly mortgage costs.</p>
            </motion.div>
            
            <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn}>
              <MortgageCalculator />
            </motion.div>
          </div>
        </div>
      </section>

      {/* Process Section */}
      <section className="py-24 bg-muted/30">
        <div className="container mx-auto px-4">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn} className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-primary mb-4">A Clear Process</h2>
            <p className="text-lg text-muted-foreground">A clear origination process designed to be transparent, with each step subject to your application and applicable requirements.</p>
            <p className="text-sm text-muted-foreground mt-4">Eligibility, underwriting, program availability, and lender requirements determine next steps. No approval or financing commitment is guaranteed.</p>
          </motion.div>

          <div className="grid md:grid-cols-4 gap-8">
            {[
               { step: "01", title: "Apply Online", desc: "Complete our guided application for review." },
               { step: "02", title: "Review Eligibility", desc: "Discuss prequalification or preapproval options based on your information and program requirements." },
               { step: "03", title: "Underwriting", desc: "Our team reviews documentation and underwrites your file according to applicable requirements." },
               { step: "04", title: "Next Steps", desc: "If eligible, review available disclosures and closing requirements before deciding how to proceed." }
            ].map((item, i) => (
              <motion.div 
                key={i} initial="hidden" whileInView="visible" viewport={{ once: true }}
                variants={{ hidden: { opacity: 0, y: 20 }, visible: { opacity: 1, y: 0, transition: { delay: i * 0.1 } } }}
                className="relative"
              >
                <div className="text-6xl font-serif font-bold text-primary/10 mb-4">{item.step}</div>
                <h3 className="font-bold text-xl mb-2">{item.title}</h3>
                <p className="text-muted-foreground">{item.desc}</p>
                {i < 3 && <div className="hidden md:block absolute top-8 -right-4 w-8 h-[2px] bg-border" />}
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 bg-accent relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-white via-transparent to-transparent"></div>
        <div className="container mx-auto px-4 relative z-10 text-center">
          <motion.div initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn} className="max-w-2xl mx-auto space-y-8">
            <h2 className="font-serif text-4xl md:text-5xl font-bold text-primary">Ready to make your move?</h2>
            <p className="text-xl text-primary/80">Connect with a 1stNMB loan advisor to discuss California mortgage and real-estate financing options.</p>
            <div className="flex flex-col sm:flex-row justify-center gap-4 pt-4">
              <Link href="/long-term-application">
                <Button size="lg" className="text-lg h-14 px-8 w-full sm:w-auto bg-primary text-white hover:bg-primary/90 shadow-xl">
                  Start Application
                </Button>
              </Link>
              <Link href="/contact">
                <Button size="lg" variant="outline" className="text-lg h-14 px-8 w-full sm:w-auto border-primary text-primary hover:bg-primary/5">
                  Speak with an Advisor
                </Button>
              </Link>
            </div>
            <p className="text-sm text-primary/70 max-w-2xl mx-auto">
              Rates, terms, program availability, and eligibility are subject to underwriting and lender requirements. No approval, savings, closing result, or financing commitment is guaranteed.
            </p>
          </motion.div>
        </div>
      </section>
    </div>
  );
}