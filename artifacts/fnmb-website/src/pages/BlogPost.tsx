import { useParams, Link } from "wouter";
import { motion } from "framer-motion";
import { ArrowLeft, Calendar, User } from "lucide-react";
import { Button } from "@/components/ui/button";

const POSTS = {
  "navigating-interest-rates-2025": {
    title: "Navigating Interest Rates in 2025: What Buyers Need to Know",
    date: "October 12, 2024",
    author: "1stNMB Editorial Team",
    image: "/images/blog-2.png",
    content: `
      <p>This dated educational article from the 1stNMB editorial team provides general information for borrowers considering a home purchase. Interest rates, loan programs, terms, and qualification requirements vary based on the applicant, property, lender, and market conditions.</p>
      <h3>Factors to Review</h3>
      <p>Borrowers may review credit history, debt-to-income ratio, available funds for a down payment and closing costs, property type, and intended use. A conversation with a mortgage and real-estate financing broker can help identify documentation and program questions.</p>
      <ul>
        <li><strong>Focus on what you can control:</strong> Your credit score, debt-to-income ratio, and down payment.</li>
        <li><strong>Consider your longer-term plans:</strong> A refinance may be an option if you meet applicable requirements, but approval, savings, costs, and future availability are not guaranteed.</li>
        <li><strong>Review financing structures:</strong> Seller contributions or rate buy-downs may be available in some transactions, subject to the contract, lender, and program requirements.</li>
      </ul>
      <p>1stNMB is a California mortgage and real-estate financing broker. Financing options and terms are subject to eligibility, underwriting, lender requirements, and program availability. For investment properties outside California, financing may be available through eligible lending partners, subject to property and lender state licensing, underwriting, and program requirements.</p>
      <p><strong>General information disclaimer:</strong> This article is dated October 12, 2024 and is not financial, tax, or legal advice, a rate quote, an approval, or a commitment to lend. Information and program availability may change.</p>
    `
  }
};

export default function BlogPost() {
  const params = useParams();
  const post = POSTS[params.slug as keyof typeof POSTS];

  if (!post) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center">
        <h1 className="font-serif text-3xl font-bold mb-4">Post Not Found</h1>
        <Link href="/blog">
          <Button variant="outline">Return to Blog</Button>
        </Link>
      </div>
    );
  }

  return (
    <article className="min-h-screen bg-white pb-24">
      <div className="container mx-auto px-4 max-w-4xl py-12">
        <Link href="/blog">
          <Button variant="ghost" className="mb-8 pl-0 hover:bg-transparent hover:text-accent">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to all articles
          </Button>
        </Link>

        <motion.div 
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="space-y-8"
        >
          <h1 className="font-serif text-4xl md:text-5xl font-bold text-primary leading-tight">
            {post.title}
          </h1>

          <div className="flex flex-wrap items-center gap-6 text-sm text-muted-foreground border-b pb-8">
            <div className="flex items-center">
              <Calendar className="mr-2 h-4 w-4" />
              {post.date}
            </div>
            <div className="flex items-center">
              <User className="mr-2 h-4 w-4" />
              {post.author}
            </div>
          </div>

          <img 
            src={post.image} 
            alt={post.title} 
            className="w-full aspect-video object-cover rounded-xl shadow-md"
          />

          <div 
            className="prose prose-lg prose-blue max-w-none pt-8"
            dangerouslySetInnerHTML={{ __html: post.content }}
          />

          <div className="bg-muted/30 border border-border p-8 rounded-xl mt-12 text-center">
            <h3 className="font-serif text-2xl font-bold text-primary mb-4">Ready to discuss your options?</h3>
            <p className="text-muted-foreground mb-6">A 1stNMB advisor can help you review mortgage and real-estate financing options for your situation.</p>
            <Link href="/contact">
              <Button size="lg">Contact an Advisor</Button>
            </Link>
            <p className="text-xs text-muted-foreground/80 max-w-xl mx-auto mt-4">
              Rates, terms, availability, and eligibility are subject to underwriting and lender requirements. Contacting us does not guarantee approval or create a financing commitment.
            </p>
          </div>
        </motion.div>
      </div>
    </article>
  );
}