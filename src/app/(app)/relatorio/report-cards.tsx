"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export type ReportSlide = { id: string; title: string; content: React.ReactNode };

/**
 * Cartões do relatório, um ao lado do outro: arrasta para o lado para ver o próximo.
 * Os pontinhos mostram em qual cartão você está; as setas fazem o mesmo sem arrastar.
 */
export function ReportCards({ label, slides }: { label: string; slides: ReportSlide[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  // O cartão ativo é o que está mais perto do começo da área visível.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const cards = [...element.children] as HTMLElement[];
        const start = cards[0]?.offsetLeft ?? 0;
        let closest = 0;
        cards.forEach((card, index) => {
          const distance = Math.abs(card.offsetLeft - start - element.scrollLeft);
          if (distance < Math.abs(cards[closest].offsetLeft - start - element.scrollLeft)) closest = index;
        });
        setActive(closest);
      });
    };
    element.addEventListener("scroll", update, { passive: true });
    return () => {
      element.removeEventListener("scroll", update);
      cancelAnimationFrame(frame);
    };
  }, []);

  const go = (index: number) => {
    const element = scroller.current;
    if (!element) return;
    const cards = [...element.children] as HTMLElement[];
    const target = cards[Math.max(0, Math.min(index, cards.length - 1))];
    if (!target) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollTo({ left: target.offsetLeft - cards[0].offsetLeft, behavior: reduceMotion ? "auto" : "smooth" });
  };

  return (
    <section aria-roledescription="carrossel" aria-label={label}>
      <div
        ref={scroller}
        tabIndex={0}
        className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-px-5 px-5 [scrollbar-width:none] focus-visible:outline-offset-[-3px] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((slide, index) => (
          <div
            key={slide.id}
            id={`cartao-${slide.id}`}
            role="group"
            aria-roledescription="cartão"
            aria-label={`${index + 1} de ${slides.length}: ${slide.title}`}
            className="w-full shrink-0 snap-start snap-always rounded-3xl bg-nevoa p-5"
          >
            {slide.content}
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => go(active - 1)}
          disabled={active === 0}
          aria-label="Cartão anterior"
          className="flex size-11 items-center justify-center rounded-full bg-nevoa disabled:opacity-35"
        >
          <ChevronLeft aria-hidden size={22} />
        </button>
        <div className="flex items-center">
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => go(index)}
              aria-label={`Cartão ${index + 1}: ${slide.title}`}
              aria-current={index === active ? "true" : undefined}
              className="flex h-11 w-7 items-center justify-center"
            >
              <span
                aria-hidden
                className={`block h-2 rounded-full transition-[width,background-color] motion-reduce:transition-none ${
                  index === active ? "w-5 bg-grafite" : "w-2 bg-nevoa-forte"
                }`}
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => go(active + 1)}
          disabled={active === slides.length - 1}
          aria-label="Próximo cartão"
          className="flex size-11 items-center justify-center rounded-full bg-nevoa disabled:opacity-35"
        >
          <ChevronRight aria-hidden size={22} />
        </button>
      </div>
    </section>
  );
}
