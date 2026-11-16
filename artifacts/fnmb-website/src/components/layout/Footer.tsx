import { Link } from "wouter";
import { Phone, Mail, MapPin, Facebook, Twitter, Linkedin, Instagram } from "lucide-react";
import logoIcon from "@assets/fnmb-icon.png";

export function Footer() {
  return (
    <footer className="bg-primary text-primary-foreground pt-16 pb-8 border-t-4 border-accent">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12 mb-12">
          {/* Brand */}
          <div className="space-y-4">
            <div className="mb-6 flex items-center gap-3">
              <img
                src={logoIcon}
                alt="1stNMB"
                className="h-14 w-auto object-contain"
              />
              <div className="flex flex-col leading-none">
                <span className="font-bold text-lg text-white tracking-tight">
                  1stNMB
                </span>
                <span className="text-[10px] font-semibold tracking-[0.2em] uppercase mt-1 text-accent">
                  Your Path to Home Ownership
                </span>
              </div>
            </div>
            <p className="text-primary-foreground/80 leading-relaxed text-sm">
              1stNMB is a mortgage and real-estate financing broker in California, offering financing guidance for homebuyers and real-estate investors.
            </p>
            <div className="flex gap-4 pt-2">
              <a href="#" className="text-primary-foreground/60 hover:text-accent transition-colors">
                <Facebook className="h-5 w-5" />
              </a>
              <a href="#" className="text-primary-foreground/60 hover:text-accent transition-colors">
                <Twitter className="h-5 w-5" />
              </a>
              <a href="#" className="text-primary-foreground/60 hover:text-accent transition-colors">
                <Linkedin className="h-5 w-5" />
              </a>
              <a href="#" className="text-primary-foreground/60 hover:text-accent transition-colors">
                <Instagram className="h-5 w-5" />
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h4 className="font-serif text-lg font-semibold mb-6 relative inline-block">
              Quick Links
              <span className="absolute -bottom-2 left-0 w-1/2 h-1 bg-accent rounded-full"></span>
            </h4>
            <ul className="space-y-3">
              <li><Link href="/" className="text-primary-foreground/80 hover:text-accent transition-colors">Home</Link></li>
              <li><Link href="/about" className="text-primary-foreground/80 hover:text-accent transition-colors">About Us</Link></li>
              <li><Link href="/services" className="text-primary-foreground/80 hover:text-accent transition-colors">Loan Programs</Link></li>
              <li><Link href="/blog" className="text-primary-foreground/80 hover:text-accent transition-colors">Mortgage Insights</Link></li>
              <li><Link href="/contact" className="text-primary-foreground/80 hover:text-accent transition-colors">Contact Us</Link></li>
            </ul>
          </div>

          {/* Services */}
          <div>
            <h4 className="font-serif text-lg font-semibold mb-6 relative inline-block">
              Our Services
              <span className="absolute -bottom-2 left-0 w-1/2 h-1 bg-accent rounded-full"></span>
            </h4>
            <ul className="space-y-3">
              <li><Link href="/services" className="text-primary-foreground/80 hover:text-accent transition-colors">Conventional Loans</Link></li>
              <li><Link href="/services" className="text-primary-foreground/80 hover:text-accent transition-colors">FHA & VA Loans</Link></li>
              <li><Link href="/services" className="text-primary-foreground/80 hover:text-accent transition-colors">Refinancing</Link></li>
              <li><Link href="/services" className="text-primary-foreground/80 hover:text-accent transition-colors">Bridge Financing</Link></li>
              <li><Link href="/hard-money-loans" className="text-primary-foreground/80 hover:text-accent transition-colors">Hard Money Loans</Link></li>
              <li><Link href="/services" className="text-primary-foreground/80 hover:text-accent transition-colors">Investment Property</Link></li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="font-serif text-lg font-semibold mb-6 relative inline-block">
              Contact Info
              <span className="absolute -bottom-2 left-0 w-1/2 h-1 bg-accent rounded-full"></span>
            </h4>
            <ul className="space-y-4">
              <li className="flex items-start gap-3 text-primary-foreground/80">
                <MapPin className="h-5 w-5 text-accent mt-0.5 flex-shrink-0" />
                <span>21900 Burbank Blvd., #205<br/>Woodland Hills, CA 91367</span>
              </li>
              <li className="flex items-center gap-3 text-primary-foreground/80">
                <Phone className="h-5 w-5 text-accent flex-shrink-0" />
                <span>(818) 371-1665</span>
              </li>
              <li className="flex items-center gap-3 text-primary-foreground/80">
                <Mail className="h-5 w-5 text-accent flex-shrink-0" />
                <span>info@1stnmb.com</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-primary-foreground/10 pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="text-primary-foreground/60 text-sm text-center md:text-left space-y-2 max-w-3xl">
            <p>&copy; {new Date().getFullYear()} 1stNMB. All rights reserved.</p>
            <p>
              Pacific Inter Capital Investment Solutions, Inc., doing business as First Nationwide Mortgage Bankers.
            </p>
            <p>
              1stNMB is a mortgage and real-estate financing broker in California. California DRE Corporation License{" "}
              <a
                href="https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=01875449"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-accent transition-colors"
              >
                01875449
              </a>{" "}
              ·{" "}
              <a
                href="https://www.nmlsconsumeraccess.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-accent transition-colors"
              >
                NMLS Company ID 327221
              </a>
            </p>
            <p>
              Edward Frish: California DRE Broker License{" "}
              <a
                href="https://www2.dre.ca.gov/PublicASP/pplinfo.asp?License_id=01252271"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-accent transition-colors"
              >
                01252271
              </a>{" "}
              ·{" "}
              <a
                href="https://www.nmlsconsumeraccess.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-accent transition-colors"
              >
                NMLS Individual ID 1345213
              </a>
            </p>
            <p>
              Investment property financing outside California is potentially available only through eligible lending partners and is subject to property, lender, state, licensing, and underwriting requirements.
            </p>
            <p>
              Financing is subject to underwriting, eligibility, rates, terms, and availability. No information on this site is a guarantee of approval or a commitment to lend.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-4 text-sm text-primary-foreground/60">
            <Link href="/privacy-policy" className="hover:text-accent transition-colors">Privacy Policy</Link>
            <Link href="/terms-of-use" className="hover:text-accent transition-colors">Terms of Use</Link>
            <Link href="/accessibility" className="hover:text-accent transition-colors">Accessibility</Link>
            <a
              href="https://crm.1stnmb.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-accent transition-colors"
            >
              Staff Login
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}