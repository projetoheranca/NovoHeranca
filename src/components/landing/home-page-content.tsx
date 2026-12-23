"use client";

import Image from "next/image";
import Link from "next/link";
import { LandingHeader } from "@/components/landing/header";
import { LandingFooter } from "@/components/landing/footer";
import { TrackedCta } from "@/components/landing/tracked-cta";
import {
  AvatarDigitalPreview,
  HomeFaqAccordion,
} from "@/components/landing/home-interactive-showcases";
import { PublicTree3DShowcase } from "@/components/landing/public-tree-3d-showcase";
import { cn } from "@/lib/utils";
import { useHomeLocale } from "@/context/home-locale-context";
import { BetaBadge } from "@/components/ui/beta-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ArrowRight,
  CalendarHeart,
  Check,
  Clock,
  FileKey2,
  Gem,
  Heart,
  HeartHandshake,
  KeyRound,
  Lock,
  MessageCircle,
  Mic,
  PlayCircle,
  Rocket,
  Shield,
  ShieldCheck,
  Sparkles,
  TreePine,
  Users,
} from "lucide-react";

const AVATAR_FEATURE_ICONS = [MessageCircle, Mic, HeartHandshake];
const TREE_FEATURE_ICONS = [TreePine, Users, KeyRound];
const VAULT_PILLAR_ICONS = [CalendarHeart, Clock, FileKey2, Lock];

const PLAN_ICONS: Record<string, React.ElementType> = {
  Teste: Rocket,
  Mensal: Shield,
  Anual: Gem,
};

export function HomePageContent() {
  const { t } = useHomeLocale();

  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground selection:bg-primary/25">
      <LandingHeader />

      <main className="flex-1">
        {/* ================================================================
            1. HERO AFETIVO & CLEAN
           ================================================================ */}
        <section className="relative w-full min-h-[88vh] flex items-center justify-center overflow-hidden pt-28 pb-20 sm:pt-32 sm:pb-24">
          <Image
            src="/img/hero-legado.jpg"
            alt={t.hero.imageAlt}
            fill
            priority
            sizes="100vw"
            className="object-cover object-center opacity-35 scale-105"
          />
          <div
            className="absolute inset-0 z-10"
            style={{
              background:
                "radial-gradient(ellipse 75% 65% at 50% 35%, rgba(16, 36, 62, 0.55) 0%, rgba(7, 13, 25, 0.88) 62%, rgba(5, 9, 17, 0.98) 100%)",
            }}
          />
          <div
            className="pointer-events-none absolute inset-0 z-10"
            style={{
              background:
                "radial-gradient(circle at 50% 28%, rgba(251, 191, 36, 0.14) 0%, rgba(56, 189, 248, 0.08) 38%, rgba(0,0,0,0) 70%)",
            }}
          />

          <div className="relative z-20 container mx-auto px-4 md:px-6 max-w-4xl text-center space-y-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-white/[0.06] backdrop-blur-md px-4 py-1.5 text-xs font-medium text-amber-200">
              <Heart className="w-3.5 h-3.5 text-amber-300 fill-amber-300/30" />
              <span>{t.hero.badge}</span>
            </div>

            <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-[64px] font-black tracking-tight text-white leading-[1.08]">
              {t.hero.headlinePrefix}
              <span
                className="font-normal italic text-amber-200"
                style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
              >
                {t.hero.headlineHighlight}
              </span>
            </h1>

            <p className="max-w-2xl mx-auto text-base sm:text-lg md:text-xl text-slate-200/90 leading-relaxed font-normal">
              {t.hero.subtitleBeforeTree}
              <strong className="text-white font-semibold">
                {t.hero.subtitleTreeStrong}
              </strong>
              {t.hero.subtitleBetween}
              <strong className="text-white font-semibold">
                {t.hero.subtitleAvatarStrong}
              </strong>
              {t.hero.subtitleAfter}
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <TrackedCta
                href="/signup?plan=mensal"
                eventName="hero_cta"
                location="hero"
                size="lg"
                className="w-full sm:w-auto rounded-2xl px-8 h-12 text-base font-bold shadow-xl shadow-primary/25"
              >
                <span>{t.hero.primaryCta}</span>
                <ArrowRight className="ml-2 h-4 w-4" />
              </TrackedCta>

              <Link
                href="#como-funciona"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl h-12 px-6 text-sm font-semibold text-white/90 hover:text-white bg-white/[0.07] hover:bg-white/[0.12] border border-white/15 backdrop-blur-md transition-colors"
              >
                <PlayCircle className="w-4 h-4 text-amber-300" />
                <span>{t.hero.secondaryCta}</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2 text-xs sm:text-sm text-slate-300/85">
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-400" />
                {t.hero.trustNoCard}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                {t.hero.trustEncryption}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-300" />
                {t.hero.trustFast}
              </span>
            </div>
          </div>
        </section>

        {/* ================================================================
            2. FATOS REAIS QUE CONVENCEM PELA VERDADE
           ================================================================ */}
        <section className="w-full py-20 md:py-24 border-y border-border/50 bg-card/30">
          <div className="container mx-auto px-4 md:px-6 max-w-6xl">
            <div className="max-w-2xl mx-auto text-center mb-14 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                {t.facts.eyebrow}
              </span>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                {t.facts.title}
              </h2>
              <p className="text-muted-foreground text-sm sm:text-base leading-relaxed">
                {t.facts.subtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {t.facts.items.map((fact) => (
                <div
                  key={fact.metric}
                  className="rounded-3xl border border-border/70 bg-background/70 p-7 flex flex-col justify-between space-y-4 hover:border-primary/40 transition-colors"
                >
                  <div className="space-y-3">
                    <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-amber-500 dark:text-amber-300">
                      {fact.eyebrow}
                    </span>
                    <div
                      className="text-4xl sm:text-5xl font-bold tracking-tight text-foreground"
                      style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                    >
                      {fact.metric}
                    </div>
                    <h3 className="text-base sm:text-lg font-bold leading-snug">
                      {fact.title}
                    </h3>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {fact.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================================================================
            3. VITRINE 1: AVATAR DIGITAL (CLONAGEM DE PERSONALIDADE & VOZ)
           ================================================================ */}
        <section
          id="avatar-digital"
          className="w-full py-20 md:py-28 scroll-mt-20"
        >
          <div className="container mx-auto px-4 md:px-6 max-w-6xl">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Copy */}
              <div className="lg:col-span-5 space-y-6">
                <div className="inline-flex flex-wrap items-center gap-2 rounded-full bg-primary/10 border border-primary/25 px-3.5 py-1 text-xs font-semibold text-primary">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t.avatarSection.badge}</span>
                  <BetaBadge size="xs" />
                </div>

                <h2 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
                  {t.avatarSection.title}
                </h2>

                <p className="text-muted-foreground text-sm sm:text-base leading-relaxed">
                  {t.avatarSection.description}
                </p>

                <div className="space-y-3.5 pt-1">
                  {t.avatarSection.features.map((item, idx) => {
                    const Icon = AVATAR_FEATURE_ICONS[idx] || Sparkles;
                    return (
                      <div key={item.title} className="flex items-start gap-3.5">
                        <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-foreground">
                            {item.title}
                          </h3>
                          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <TrackedCta
                    href="/signup?plan=mensal"
                    eventName="avatar_showcase_cta"
                    location="avatar_section"
                    className="rounded-xl px-6 font-semibold"
                  >
                    <span>{t.avatarSection.cta}</span>
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </TrackedCta>
                  <Link
                    href="/avatar-digital"
                    className="text-xs sm:text-sm font-medium text-muted-foreground hover:text-primary underline-offset-4 hover:underline"
                  >
                    {t.avatarSection.learnMore}
                  </Link>
                </div>
              </div>

              {/* Right Interactive Preview */}
              <div className="lg:col-span-7">
                <AvatarDigitalPreview />
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            4. VITRINE 2: ÁRVORE GENEALÓGICA 3D & O FIO DA VIDA
           ================================================================ */}
        <section
          id="arvore-genealogica"
          className="w-full py-20 md:py-28 bg-card/30 border-y border-border/50 scroll-mt-20"
        >
          <div className="container mx-auto px-4 md:px-6 max-w-7xl space-y-10">
            {/* Header Copy */}
            <div className="max-w-3xl mx-auto text-center space-y-5">
              <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-1 text-xs font-semibold text-emerald-500">
                <TreePine className="w-3.5 h-3.5" />
                <span>{t.treeSection.badge}</span>
                <BetaBadge size="xs" />
              </div>

              <h2 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
                {t.treeSection.title}
              </h2>

              <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl mx-auto">
                {t.treeSection.description}
              </p>

              <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                <TrackedCta
                  href="/signup?plan=mensal"
                  eventName="tree_showcase_cta"
                  location="tree_section"
                  variant="outline"
                  className="rounded-xl px-6 font-semibold border-emerald-500/40 hover:bg-emerald-500/10"
                >
                  <span>{t.treeSection.cta}</span>
                  <ArrowRight className="ml-2 h-4 w-4" />
                </TrackedCta>
                <Link
                  href="/arvore-genealogica-3d"
                  className="text-xs sm:text-sm font-medium text-muted-foreground hover:text-emerald-500 underline-offset-4 hover:underline"
                >
                  {t.treeSection.learnMore}
                </Link>
              </div>
            </div>

            {/* Full-Width Real Interactive 3D Tree of Life & Orchard Genesis */}
            <PublicTree3DShowcase
              hideLineagePanel
              lazyMount
              canvasHeightClass="h-[520px] sm:h-[600px] lg:h-[660px]"
              labels={{
                title: t.treePreview.title.split('•')[0]?.trim() || 'Árvore Genealógica 3D',
                subtitle: t.treePreview.subtitle,
              }}
            />

            {/* Feature Strip Underneath */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
              {t.treeSection.features.map((item, idx) => {
                const Icon = TREE_FEATURE_ICONS[idx] || TreePine;
                return (
                  <div
                    key={item.title}
                    className="flex items-start gap-3.5 rounded-2xl border border-border/60 bg-background/50 p-5"
                  >
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-foreground">
                        {item.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ================================================================
            5. VITRINE 3: COFRE AFETIVO, CARTAS FUTURAS & PROTEÇÃO PRÁTICA
           ================================================================ */}
        <section className="w-full py-20 md:py-28">
          <div className="container mx-auto px-4 md:px-6 max-w-6xl">
            <div className="max-w-2xl mx-auto text-center mb-14 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                {t.vaultSection.eyebrow}
              </span>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                {t.vaultSection.title}
              </h2>
              <p className="text-muted-foreground text-sm sm:text-base">
                {t.vaultSection.subtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {t.vaultSection.pillars.map((pillar, idx) => {
                const Icon = VAULT_PILLAR_ICONS[idx] || Lock;
                return (
                  <div
                    key={pillar.title}
                    className="rounded-3xl border border-border/70 bg-card/40 p-7 flex items-start gap-5 hover:border-primary/40 transition-colors"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="space-y-2">
                      <h3 className="text-lg font-bold tracking-tight">
                        {pillar.title}
                      </h3>
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        {pillar.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ================================================================
            6. COMO FUNCIONA (3 PASSOS CALMOS) + VÍDEO DEMONSTRATIVO
           ================================================================ */}
        <section
          id="como-funciona"
          className="w-full py-20 md:py-28 bg-card/30 border-y border-border/50 scroll-mt-20"
        >
          <div className="container mx-auto px-4 md:px-6 max-w-6xl">
            <div className="max-w-2xl mx-auto text-center mb-14 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                {t.howItWorks.eyebrow}
              </span>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                {t.howItWorks.title}
              </h2>
              <p className="text-muted-foreground text-sm sm:text-base">
                {t.howItWorks.subtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-14">
              {t.howItWorks.steps.map((step) => (
                <div
                  key={step.num}
                  className="rounded-3xl border border-border/70 bg-background/70 p-7 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="text-3xl font-bold text-primary/90"
                      style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                    >
                      {step.num}
                    </span>
                    <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-muted text-muted-foreground">
                      {step.time}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold">{step.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>

            {/* Clean video container with preload="none" for fast LCP */}
            <div className="max-w-3xl mx-auto space-y-4 text-center">
              <div className="rounded-3xl overflow-hidden border border-border/70 bg-black shadow-2xl aspect-video">
                <video
                  controls
                  preload="none"
                  poster="/img/hero-legado.jpg"
                  className="w-full h-full object-cover"
                >
                  <source src="/videos/video1.mp4" type="video/mp4" />
                  {t.howItWorks.videoUnsupported}
                </video>
              </div>
              <p className="text-xs text-muted-foreground">
                {t.howItWorks.videoCaption}
              </p>
            </div>
          </div>
        </section>

        {/* ================================================================
            7. HISTÓRIAS HUMANAS & VOZES DE QUEM JÁ PRESERVOU SEU LEGADO
           ================================================================ */}
        <section className="w-full py-20 md:py-28">
          <div className="container mx-auto px-4 md:px-6 max-w-6xl space-y-16">
            <div>
              <div className="max-w-2xl mx-auto text-center mb-12 space-y-3">
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                  {t.stories.eyebrow}
                </span>
                <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                  {t.stories.title}
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {t.stories.items.map((story) => (
                  <Card
                    key={story.image}
                    className="overflow-hidden rounded-3xl border-border/70 bg-card/40 flex flex-col"
                  >
                    <div className="relative h-52 w-full overflow-hidden">
                      <Image
                        src={story.image}
                        alt={story.title}
                        fill
                        sizes="(max-width: 1024px) 100vw, 33vw"
                        className="object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                      <span className="absolute top-3 left-3 text-[11px] font-semibold px-3 py-1 rounded-full bg-black/55 backdrop-blur-md text-amber-200 border border-white/15">
                        {story.tag}
                      </span>
                    </div>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-lg leading-snug">
                        {story.title}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {story.person}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex-1 flex flex-col justify-between gap-4">
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        {story.body}
                      </p>
                      <p className="text-xs font-semibold text-primary pt-3 border-t border-border/60 flex items-center gap-1.5">
                        <Heart className="w-3.5 h-3.5 shrink-0" />
                        <span>{story.takeaway}</span>
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>

            {/* Clean editorial member notes */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {t.stories.notes.map((note) => (
                <div
                  key={note.name}
                  className="rounded-3xl border border-border/70 bg-card/30 p-6 flex flex-col justify-between gap-5"
                >
                  <p className="text-sm text-foreground/90 leading-relaxed italic">
                    &ldquo;{note.quote}&rdquo;
                  </p>
                  <div className="flex items-center gap-3 pt-3 border-t border-border/50">
                    <div className="w-10 h-10 rounded-full bg-primary/15 border border-primary/30 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                      {note.initials}
                    </div>
                    <div>
                      <div className="text-sm font-bold">{note.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {note.context}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================================================================
            8. PLANOS TRANSPARENTES
           ================================================================ */}
        <section
          id="planos"
          className="w-full py-20 md:py-28 bg-card/30 border-y border-border/50 scroll-mt-20"
        >
          <div className="container mx-auto px-4 md:px-6 max-w-6xl">
            <div className="max-w-2xl mx-auto text-center mb-14 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                {t.plans.eyebrow}
              </span>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                {t.plans.title}
              </h2>
              <p className="text-muted-foreground text-sm sm:text-base">
                {t.plans.subtitle}
              </p>
            </div>

            <div className="mx-auto grid max-w-5xl items-stretch gap-6 md:grid-cols-3">
              {t.plans.items.map((plan) => {
                const isRecommended = plan.id === "Mensal";
                const Icon = PLAN_ICONS[plan.id] || Rocket;
                const linkHref = `/signup?plan=${plan.id.toLowerCase()}`;
                return (
                  <Card
                    key={plan.id}
                    className={cn(
                      "relative flex flex-col rounded-3xl border transition-all",
                      isRecommended
                        ? "border-primary ring-2 ring-primary/30 shadow-2xl bg-card"
                        : "border-border/70 bg-background/70"
                    )}
                  >
                    {plan.discount && (
                      <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3.5 py-1 text-xs font-semibold text-primary-foreground shadow whitespace-nowrap">
                        {plan.discount}
                      </div>
                    )}
                    <CardHeader
                      className={cn(
                        "items-center pb-4 text-center",
                        plan.discount && "pt-8"
                      )}
                    >
                      <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-2">
                        <Icon className="h-5 w-5" />
                      </div>
                      <CardTitle className="text-xl font-bold">
                        {plan.displayName}
                      </CardTitle>
                      <CardDescription className="pt-1">
                        <span className="text-4xl font-black tracking-tight text-foreground">
                          {plan.priceDisplay}
                          <span className="text-sm font-normal text-muted-foreground">
                            {plan.periodLabel}
                          </span>
                        </span>
                      </CardDescription>
                      {plan.equivalentNote && (
                        <p className="text-xs text-emerald-500 font-medium">
                          {plan.equivalentNote}
                        </p>
                      )}
                    </CardHeader>
                    <CardContent className="flex-1">
                      <ul className="space-y-2.5 text-sm text-muted-foreground">
                        {plan.features.map((feature) => (
                          <li key={feature} className="flex items-start gap-2.5">
                            <Check className="h-4 w-4 mt-0.5 text-primary shrink-0" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                    <CardFooter className="flex-col gap-2 pt-4">
                      <TrackedCta
                        href={linkHref}
                        eventName="plan_cta"
                        location="plans_section"
                        planSelected={plan.id}
                        variant={isRecommended ? "default" : "outline"}
                        className="w-full rounded-xl font-semibold"
                      >
                        {plan.ctaLabel}
                      </TrackedCta>
                      <p className="text-[11px] text-muted-foreground">
                        {plan.footnote}
                      </p>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* ================================================================
            9. FAQ ESSENCIAL + CTA FINAL AFETIVO & ACOLHEDOR
           ================================================================ */}
        <section id="duvidas" className="w-full py-20 md:py-24 scroll-mt-20">
          <div className="container mx-auto px-4 md:px-6 max-w-3xl">
            <div className="text-center mb-12 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                {t.faq.eyebrow}
              </span>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                {t.faq.title}
              </h2>
            </div>

            <HomeFaqAccordion items={t.faq.items} />

            <div className="text-center mt-8">
              <Link
                href="/pricing#faq"
                className="text-sm font-medium text-primary hover:underline underline-offset-4"
              >
                {t.faq.seeAllLink}
              </Link>
            </div>
          </div>
        </section>

        {/* Final Emotional Sanctuary CTA */}
        <section className="w-full py-20 md:py-24 px-4">
          <div
            className="container mx-auto max-w-5xl rounded-[2rem] border border-white/10 p-8 sm:p-14 text-center text-white shadow-2xl relative overflow-hidden"
            style={{
              background:
                "radial-gradient(ellipse 80% 70% at 50% 20%, rgba(251, 191, 36, 0.16) 0%, rgba(37, 99, 235, 0.22) 45%, rgba(7, 13, 25, 0.98) 100%)",
            }}
          >
            <div className="max-w-2xl mx-auto space-y-6 relative z-10">
              <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center mx-auto">
                <Heart className="w-6 h-6 text-amber-300 fill-amber-300/25" />
              </div>

              <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight leading-tight">
                {t.finalCta.titlePrefix}
                <span
                  className="font-normal italic text-amber-200"
                  style={{ fontFamily: "'Playfair Display', Georgia, serif" }}
                >
                  {t.finalCta.titleHighlight}
                </span>
              </h2>

              <p className="text-slate-200/85 text-sm sm:text-base md:text-lg leading-relaxed">
                {t.finalCta.description}
              </p>

              <div className="pt-2 flex flex-col items-center gap-3">
                <TrackedCta
                  href="/signup?plan=mensal"
                  eventName="final_cta"
                  location="footer_section"
                  size="lg"
                  className="rounded-2xl px-8 h-12 text-base font-bold bg-white text-slate-950 hover:bg-slate-100 shadow-xl"
                >
                  <span>{t.finalCta.cta}</span>
                  <ArrowRight className="ml-2 h-4 w-4" />
                </TrackedCta>
                <p className="text-xs text-slate-300/85">
                  {t.finalCta.trustLine}
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
