import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { SeoManager } from "@/components/SeoManager";
import { JsonLdManager } from "@/components/JsonLdManager";
import { TrackingProvider } from "@/components/TrackingProvider";
import NotFound from "@/pages/not-found";

import Home from "@/pages/Home";
import About from "@/pages/About";
import Services from "@/pages/Services";
import Blog from "@/pages/Blog";
import BlogPost from "@/pages/BlogPost";
import Contact from "@/pages/Contact";
import PrivacyPolicy from "@/pages/PrivacyPolicy";
import TermsOfUse from "@/pages/TermsOfUse";
import Accessibility from "@/pages/Accessibility";
import LongTermApplication from "@/pages/LongTermApplication";
import ShortTermApplication from "@/pages/ShortTermApplication";
import HardMoneyLoans from "@/pages/HardMoneyLoans";
import HardMoneyGuide from "@/pages/HardMoneyGuide";
import HardMoneyInquiryPage from "@/pages/HardMoneyInquiry";
import DscrLoans from "@/pages/DscrLoans";
import DscrInquiryPage from "@/pages/DscrInquiry";
import Admin from "@/pages/Admin";

const queryClient = new QueryClient();

function PublicLayout() {
  return (
    <div className="min-h-[100dvh] flex flex-col font-sans">
      <Navbar />
      <main className="flex-1 mt-[82px] md:mt-[118px]">
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/about" component={About} />
          <Route path="/services" component={Services} />
          <Route path="/dscr-loans" component={DscrLoans} />
          <Route path="/blog" component={Blog} />
          <Route path="/blog/:slug" component={BlogPost} />
          <Route path="/contact" component={Contact} />
          <Route path="/privacy-policy" component={PrivacyPolicy} />
          <Route path="/privacy" component={PrivacyPolicy} />
          <Route path="/terms-of-use" component={TermsOfUse} />
          <Route path="/terms" component={TermsOfUse} />
          <Route path="/accessibility" component={Accessibility} />
          <Route path="/long-term-application" component={LongTermApplication} />
          <Route path="/short-term-application" component={ShortTermApplication} />
          <Route path="/hard-money-loans" component={HardMoneyLoans} />
          <Route path="/hard-money-loans/:slug" component={HardMoneyGuide} />
          <Route path="/hard-money-inquiry" component={HardMoneyInquiryPage} />
          <Route path="/dscr-inquiry" component={DscrInquiryPage} />
          <Route component={NotFound} />
        </Switch>
      </main>
      <Footer />
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/admin" component={Admin} />
      <Route component={PublicLayout} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <TrackingProvider />
          <SeoManager />
          <JsonLdManager />
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;