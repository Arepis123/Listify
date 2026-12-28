import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ChevronRight, Lightbulb } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { buttonVariants } from "@/components/ui/button";
import { GUIDE, type HowTo, topicById } from "@/lib/guide";
import { cn } from "@/lib/utils";
import { Subpage, SubpageHeader } from "../../menu";
import { GuideText } from "../guide-text";
import { PlanPractice, ReceiptLineExample, ShopPractice } from "../practice";

const DEMOS = { plan: PlanPractice, shop: ShopPractice, "receipt-line": ReceiptLineExample };

export async function generateMetadata(props: PageProps<"/settings/guide/[topic]">): Promise<Metadata> {
  const topic = topicById((await props.params).topic);
  return topic ? { title: `${topic.title} · Listify` } : {};
}

/** One topic: its how-tos, closed so the titles can be scanned. ?show= opens one (from the search). */
export default async function GuideTopicPage(props: PageProps<"/settings/guide/[topic]">) {
  const [{ topic: id }, { show }] = await Promise.all([props.params, props.searchParams]);
  const topic = topicById(id);
  if (!topic) notFound();
  const next = GUIDE[GUIDE.indexOf(topic) + 1];

  return (
    <Subpage>
      <SubpageHeader title={topic.title} description={topic.summary} back={{ href: "/settings/guide", label: "How Listify works" }} />
      {/* keyed: coming from the search to the same topic opens the one asked for */}
      <Accordion key={String(show)} type="multiple" defaultValue={typeof show === "string" ? [show] : []}
        className="bg-card overflow-hidden rounded-xl border">
        {topic.howTos.map((h) => (
          <AccordionItem key={h.id} value={h.id} id={h.id} className="scroll-mt-4">
            <AccordionTrigger className="active:bg-muted items-center gap-3 rounded-none px-4 py-3.5 text-base hover:no-underline">
              {h.title}
            </AccordionTrigger>
            <AccordionContent className="h-auto space-y-4 px-4 pb-5">
              <HowToBody howTo={h} />
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      {next && (
        <Link href={`/settings/guide/${next.id}`} className="bg-card active:bg-muted flex items-center gap-3 rounded-xl border px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="text-muted-foreground block text-sm">Next</span>
            <span className="block font-medium">{next.title}</span>
          </span>
          <ChevronRight className="text-muted-foreground -mr-1 size-4 shrink-0" />
        </Link>
      )}
    </Subpage>
  );
}

function HowToBody({ howTo: h }: { howTo: HowTo }) {
  const Demo = h.demo && DEMOS[h.demo];
  return (
    <>
      <ol className="space-y-3">
        {h.steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-[15px] leading-6">
            <span aria-hidden className="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums">
              {i + 1}
            </span>
            <span className="text-foreground/90 min-w-0"><GuideText>{s}</GuideText></span>
          </li>
        ))}
      </ol>
      {h.examples && (
        <dl className="divide-y rounded-lg border">
          <div className="text-muted-foreground grid grid-cols-2 gap-3 px-3 py-1.5 text-xs">
            <dt>You write</dt><dd>You get</dd>
          </div>
          {h.examples.map(([typed, result]) => (
            <div key={typed} className="grid grid-cols-2 gap-3 px-3 py-2">
              <dt className="font-mono text-[13px]">{typed}</dt><dd className="font-medium">{result}</dd>
            </div>
          ))}
        </dl>
      )}
      {Demo && <Demo />}
      {h.tip && (
        <div className="bg-muted/60 text-muted-foreground flex gap-2.5 rounded-lg px-3 py-2.5 leading-relaxed">
          <Lightbulb aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0"><GuideText>{h.tip}</GuideText></span>
        </div>
      )}
      {h.link && (
        // "!": links inside an accordion are underlined otherwise
        <Link href={h.link.href} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "no-underline!")}>
          {h.link.label} <ArrowRight />
        </Link>
      )}
    </>
  );
}
