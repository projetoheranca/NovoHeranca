"use client";

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, TreePine } from 'lucide-react';
import { SIMULATION_GENEALOGICAL_FAMILY } from '@/lib/legacy/genealogy-utils';
import type { TreeShowcaseLabels } from '@/components/legacy/genealogical-tree-3d';

interface PublicTree3DShowcaseProps {
  /** Oculta o painel "O Fio da Vida" abaixo do canvas (ideal para manter a home enxuta). */
  hideLineagePanel?: boolean;
  /** Altura customizada para o container 3D. */
  canvasHeightClass?: string;
  /** Adia a montagem do WebGL até o visitante se aproximar da seção (ótimo para performance da home). */
  lazyMount?: boolean;
  /** Textos traduzidos vindos da home multilíngue (opcional). */
  labels?: TreeShowcaseLabels;
}

// Família equilibrada com 16 membros distribuídos nas 6 gerações (inclui Guardião da Chave em esmeralda).
const CURATED_DEMO_INDICES = [
  0, 1, 2,       // Tier 0: Bisavós
  6, 7, 8,       // Tier 1: Avós
  14, 15, 16,    // Tier 2: Pais & Tios
  24, 25, 26,    // Tier 3: Guardião da Chave, Cônjuge, Irmão
  36, 37,        // Tier 4: Filhos
  44, 45,        // Tier 5: Netos
];

function ShowcaseLoadingFrame({ heightClass }: { heightClass: string }) {
  return (
    <div
      className={`relative w-full ${heightClass} rounded-3xl overflow-hidden border border-amber-200/25 shadow-2xl bg-[#1a2416] flex items-center justify-center`}
    >
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/img/tree-park-bg.jpg')" }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-950/20 to-slate-950/35" />
      <div className="relative z-10 flex flex-col items-center gap-3 rounded-2xl bg-slate-950/65 border border-amber-300/30 backdrop-blur-md px-6 py-4 text-center shadow-xl">
        <div className="flex items-center gap-2 text-amber-200">
          <TreePine className="w-5 h-5" />
          <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
        </div>
        <span className="text-xs font-semibold text-white tracking-wide">
          Despertando o Pomar da Árvore da Vida 3D...
        </span>
      </div>
    </div>
  );
}

const GenealogicalTree3DDynamic = dynamic(
  () => import('@/components/legacy/genealogical-tree-3d').then((m) => m.GenealogicalTree3D),
  {
    ssr: false,
    loading: () => <ShowcaseLoadingFrame heightClass="h-[540px] sm:h-[600px] lg:h-[650px]" />,
  }
);

export function PublicTree3DShowcase({
  hideLineagePanel = false,
  canvasHeightClass = 'h-[540px] sm:h-[600px] lg:h-[650px]',
  lazyMount = false,
  labels,
}: PublicTree3DShowcaseProps) {
  const router = useRouter();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [shouldMount, setShouldMount] = useState(!lazyMount);

  useEffect(() => {
    if (!lazyMount || shouldMount) return;
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShouldMount(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShouldMount(true);
          observer.disconnect();
        }
      },
      { rootMargin: '260px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [lazyMount, shouldMount]);

  const demoMembers = useMemo(
    () =>
      CURATED_DEMO_INDICES.map((i) => SIMULATION_GENEALOGICAL_FAMILY[i]).filter(Boolean),
    []
  );

  const handleGoSignup = () => {
    router.push('/signup?plan=mensal');
  };

  return (
    <div ref={sentinelRef} className="w-full min-w-0">
      {shouldMount ? (
        <GenealogicalTree3DDynamic
          members={demoMembers}
          guardianKeyId="sim_25"
          onAddMember={handleGoSignup}
          onOpenTimeline={handleGoSignup}
          onOpenChat={handleGoSignup}
          showcaseMode
          hideLineagePanel={hideLineagePanel}
          canvasHeightClass={canvasHeightClass}
          labels={labels}
          deferGenesisUntilVisible={lazyMount}
        />
      ) : (
        <ShowcaseLoadingFrame heightClass={canvasHeightClass} />
      )}
    </div>
  );
}
