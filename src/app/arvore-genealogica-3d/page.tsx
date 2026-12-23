import type { Metadata } from 'next';
import Link from 'next/link';
import { LandingHeader } from '@/components/landing/header';
import { LandingFooter } from '@/components/landing/footer';
import { TrackedCta } from '@/components/landing/tracked-cta';
import { HomeFaqAccordion } from '@/components/landing/home-interactive-showcases';
import { PublicTree3DShowcase } from '@/components/landing/public-tree-3d-showcase';
import {
  ArrowRight,
  BookOpen,
  Heart,
  KeyRound,
  Search,
  TreePine,
  Users,
} from 'lucide-react';

const siteUrl = (
  process.env.NEXT_PUBLIC_BASE_URL || 'https://minhaherancadigital.com.br'
).replace(/\/+$/, '');

export const metadata: Metadata = {
  title: 'Árvore Genealógica 3D Online em Português — 6 Gerações e Cápsulas de Voz',
  description:
    'Construa a Árvore Genealógica 3D da sua família em até 6 gerações com retratos interativos, linha do tempo O Fio da Vida, cápsulas de voz/foto/carta e Guardião da Chave.',
  keywords: [
    'árvore genealógica 3d online',
    'árvore genealógica em português',
    'app de árvore genealógica família',
    'preservar história da família',
    'o fio da vida genealogia',
  ],
  alternates: {
    canonical: '/arvore-genealogica-3d',
  },
};

const TREE_FAQS = [
  {
    question: 'Quantas gerações cabem na Árvore Genealógica 3D?',
    answer:
      'A Árvore Genealógica 3D do Minha Herança Digital organiza até 6 gerações (de bisavós e tataravós até filhos e netos) em uma visualização interativa em tempo real com busca e aproximação suave em cada retrato.',
  },
  {
    question: 'O que é "O Fio da Vida" dentro da Árvore 3D?',
    answer:
      'O Fio da Vida é a linha do tempo afetiva integrada à árvore: ao clicar em qualquer familiar, você enxerga imediatamente quem veio antes, quem veio depois, as cápsulas de memória (áudios, cartas e fotos) e a ligação com o Avatar Digital.',
  },
  {
    question: 'O que faz o Guardião da Chave?',
    answer:
      'Você pode nomear oficialmente um familiar de confiança como Guardião da Chave para zelar pela continuidade da árvore e do legado afetivo da família através das gerações.',
  },
];

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: `${siteUrl}/` },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Árvore Genealógica 3D',
          item: `${siteUrl}/arvore-genealogica-3d`,
        },
      ],
    },
    {
      '@type': 'FAQPage',
      mainEntity: TREE_FAQS.map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.answer },
      })),
    },
  ],
};

export default function ArvoreGenealogicaPillarPage() {
  return (
    <div className="flex flex-col min-h-screen bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <LandingHeader />

      <main className="flex-1 pt-24 pb-20">
        {/* Hero */}
        <section className="container mx-auto px-4 md:px-6 max-w-7xl py-8 md:py-12 space-y-10">
          <div className="max-w-3xl mx-auto text-center space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-500">
              <TreePine className="w-3.5 h-3.5" />
              Árvore Genealógica 3D • 6 Gerações
            </span>
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
              Uma Árvore Genealógica 3D viva para seus filhos nunca perderem suas raízes.
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl mx-auto">
              Em média, histórias familiares desaparecem em apenas 3 gerações quando ficam só na
              memória. Reúna fotos, áudios, cartas e Avatares Digitais de toda a sua linhagem em
              um carvalho 3D interativo com o pomar nascendo diante dos seus olhos.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <TrackedCta
                href="/signup?plan=mensal"
                eventName="tree_pillar_hero_cta"
                location="tree_pillar"
                className="rounded-xl px-6 font-semibold"
              >
                Montar Minha Árvore Grátis (14 Dias)
                <ArrowRight className="ml-2 h-4 w-4" />
              </TrackedCta>
              <Link
                href="/avatar-digital"
                className="inline-flex items-center justify-center rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-muted transition-colors"
              >
                Conhecer Avatar Digital
              </Link>
            </div>
          </div>

          <PublicTree3DShowcase
            hideLineagePanel={false}
            lazyMount={false}
            canvasHeightClass="h-[540px] sm:h-[620px] lg:h-[680px]"
          />
        </section>

        {/* Highlights */}
        <section className="w-full py-16 border-y border-border/50 bg-card/30">
          <div className="container mx-auto px-4 md:px-6 max-w-6xl">
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-center mb-10">
              Muito além de um gráfico de nomes e datas
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                {
                  icon: Search,
                  title: 'Navegação 3D e Busca Rápida',
                  desc: 'Encontre qualquer familiar pelo nome e voe suavemente até o retrato dele na copa da árvore.',
                },
                {
                  icon: BookOpen,
                  title: 'Cápsulas de Voz, Foto e Carta',
                  desc: 'Cada pessoa na árvore tem sua própria linha do tempo para guardar histórias, receitas e gravações.',
                },
                {
                  icon: Users,
                  title: 'Unificada com Seus Avatares',
                  desc: 'Seus Avatares Digitais, Círculo Familiar e Herdeiros aparecem conectados automaticamente.',
                },
                {
                  icon: KeyRound,
                  title: 'Guardião da Chave',
                  desc: 'Nomeie com selo oficial quem herdará a missão de manter a árvore viva nas próximas gerações.',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-border/70 bg-background/70 p-6 space-y-3"
                  >
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-bold text-base">{item.title}</h3>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="container mx-auto px-4 md:px-6 max-w-3xl py-16 space-y-6">
          <div className="text-center space-y-2">
            <Heart className="w-6 h-6 text-emerald-500 mx-auto" />
            <h2 className="text-2xl sm:text-3xl font-black">Dúvidas sobre a Árvore 3D</h2>
          </div>
          <HomeFaqAccordion items={TREE_FAQS} />
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
