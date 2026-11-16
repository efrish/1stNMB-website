import { motion } from "framer-motion";
import { CheckCircle2, Shield, History, Target } from "lucide-react";
import teamMember1 from "@assets/image_1781355661153.png";
import teamMember2 from "@assets/image_1781355672927.png";
import teamMember3 from "@assets/image_1781355683997.png";

const fadeIn = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6 } }
};

export default function About() {
  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <section className="bg-primary py-24 text-white">
        <div className="container mx-auto px-4 text-center">
          <motion.h1 
            initial="hidden" animate="visible" variants={fadeIn}
            className="font-serif text-4xl md:text-6xl font-bold mb-6"
          >
            About 1stNMB
          </motion.h1>
          <motion.p 
            initial="hidden" animate="visible" variants={fadeIn} transition={{ delay: 0.1 }}
            className="text-xl text-primary-foreground/80 max-w-2xl mx-auto"
          >
            Helping homebuyers and real-estate investors navigate mortgage financing with clear, responsive guidance.
          </motion.p>
        </div>
      </section>

      <section className="py-20">
        <div className="container mx-auto px-4 max-w-6xl">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <motion.div
              initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn}
              className="flex flex-col items-center gap-6"
            >
              {/* Top: Edward centered */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5 }}
                className="flex flex-col items-center gap-2"
              >
                <div className="w-44 h-44 rounded-2xl overflow-hidden shadow-xl border-4 border-white ring-2 ring-accent/40">
                  <img src={teamMember1} alt="Edward Frish" className="w-full h-full object-cover object-top" />
                </div>
                <div className="text-center">
                  <p className="font-semibold text-primary text-sm leading-tight">Edward Frish</p>
                  <p className="text-accent text-xs font-medium mt-0.5">President / Broker / Owner</p>
                    <p className="text-muted-foreground text-[11px] leading-tight mt-2 max-w-[220px]">
                      California DRE Broker License{" "}
                      <a
                        href="https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=01252271"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-primary"
                      >
                        01252271
                      </a>
                      <br />
                      <a
                        href="https://www.nmlsconsumeraccess.org/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline hover:text-primary"
                      >
                        NMLS Individual ID 1345213
                      </a>
                    </p>
                </div>
              </motion.div>

              {/* Bottom row: Annabel left, Gaudy right */}
              <div className="flex gap-8 justify-center">
                {[
                  { src: teamMember2, alt: "Annabel R.", name: "Annabel R.", title: "Real Estate Agent · Educator · Marketing", delay: 0.15 },
                  { src: teamMember3, alt: "Gaudy R.", name: "Gaudy R.", title: "Transaction Coordinator · Office Manager", delay: 0.3 },
                ].map((member, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: member.delay, duration: 0.5 }}
                    className="flex flex-col items-center gap-2"
                  >
                    <div className="w-36 h-36 rounded-2xl overflow-hidden shadow-lg border-4 border-white ring-2 ring-accent/30">
                      <img src={member.src} alt={member.alt} className="w-full h-full object-cover object-top" />
                    </div>
                    <div className="text-center max-w-[130px]">
                      <p className="font-semibold text-primary text-sm leading-tight">{member.name}</p>
                      <p className="text-accent text-xs font-medium mt-0.5 leading-tight">{member.title}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>
            
            <motion.div 
              initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn}
              className="space-y-6"
            >
              <h2 className="font-serif text-3xl font-bold text-primary">A Mortgage Financing Partnership</h2>
              <p className="text-muted-foreground leading-relaxed text-lg">
                1stNMB is the public brand of Pacific Inter Capital Investment Solutions, Inc., doing business as First Nationwide Mortgage Bankers, a mortgage and real-estate financing broker in California. We provide clear guidance and practical financing structures for homebuyers and real-estate investors.
              </p>
              <p className="text-muted-foreground leading-relaxed text-lg">
                Company licensing: California DRE Corporation License{" "}
                <a
                  href="https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=01875449"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-primary"
                >
                  01875449
                </a>{" "}
                and{" "}
                <a
                  href="https://www.nmlsconsumeraccess.org/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-primary"
                >
                  NMLS Company ID 327221
                </a>
              </p>
              <p className="text-muted-foreground leading-relaxed text-lg">
                Investment property financing outside California is potentially available only through eligible lending partners and is subject to property, lender, state, licensing, and underwriting requirements.
              </p>
              <p className="text-muted-foreground leading-relaxed text-lg">
                We pair human expertise with modern efficiency, keeping communication clear while giving each financing request the careful attention it deserves.
              </p>
            </motion.div>
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="container mx-auto px-4 max-w-4xl">
          <div className="grid sm:grid-cols-2 gap-12">
            <motion.div 
              initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn}
              className="space-y-4"
            >
              <div className="w-12 h-12 bg-accent/20 rounded-lg flex items-center justify-center text-accent">
                <Target className="h-6 w-6" />
              </div>
              <h3 className="font-serif text-2xl font-bold text-primary">Our Mission</h3>
              <p className="text-muted-foreground leading-relaxed">
                To provide responsible, accessible, and efficient real estate financing that helps our clients build wealth and secure their financial future.
              </p>
            </motion.div>

            <motion.div 
              initial="hidden" whileInView="visible" viewport={{ once: true }} variants={fadeIn}
              className="space-y-4"
            >
              <div className="w-12 h-12 bg-accent/20 rounded-lg flex items-center justify-center text-accent">
                <Shield className="h-6 w-6" />
              </div>
              <h3 className="font-serif text-2xl font-bold text-primary">Our Values</h3>
              <ul className="space-y-3">
                {[
                  "Integrity in every transaction",
                  "Transparency in pricing and terms",
                  "Speed without sacrificing diligence",
                  "Long-term relationship building"
                ].map((val, i) => (
                  <li key={i} className="flex items-center gap-3 text-muted-foreground">
                    <CheckCircle2 className="h-5 w-5 text-accent" />
                    <span>{val}</span>
                  </li>
                ))}
              </ul>
            </motion.div>
          </div>
        </div>
      </section>
    </div>
  );
}