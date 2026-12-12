// Trascinamento semplice per riordinare elenchi (progetti, corsi, anni)
import { useState } from 'react';

export function useRiordina(ids: string[], cambia: (nuovi: string[]) => void, asse: 'x' | 'y' = 'y') {
  const [preso, setPreso] = useState<string | null>(null);
  const [sopra, setSopra] = useState<{ id: string; dopo: boolean } | null>(null);
  const props = (id: string) => ({
    draggable: true,
    'data-trascinato': preso === id || undefined,
    'data-cade': sopra?.id === id && preso !== id ? (sopra.dopo ? 'dopo' : 'prima') : undefined,
    onDragStart: (e: React.DragEvent) => { e.stopPropagation(); setPreso(id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); },
    onDragEnd: (e: React.DragEvent) => { e.stopPropagation(); setPreso(null); setSopra(null); },
    onDragOver: (e: React.DragEvent) => {
      if (!preso) return;
      e.preventDefault(); e.stopPropagation();
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const dopo = asse === 'x' ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
      if (sopra?.id !== id || sopra.dopo !== dopo) setSopra({ id, dopo });
    },
    onDrop: (e: React.DragEvent) => {
      if (!preso) return;
      e.preventDefault(); e.stopPropagation();
      if (preso && sopra && preso !== sopra.id) {
        const resto = ids.filter((x) => x !== preso);
        const i = resto.indexOf(sopra.id) + (sopra.dopo ? 1 : 0);
        resto.splice(i, 0, preso);
        cambia(resto);
      }
      setPreso(null); setSopra(null);
    },
  });
  return props;
}
