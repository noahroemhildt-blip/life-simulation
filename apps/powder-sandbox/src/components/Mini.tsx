import { cn } from '@project/components/lib/utils';

/** Kleiner quadratischer Symbolknopf (Werkzeugleisten unten und rechts) */
export default function Mini({ children, onClick, title, active, tid }: { children: React.ReactNode; onClick: () => void; title: string; active?: boolean; /** Kennung für Tutorial-Hervorhebung */ tid?: string }) {
  return (
    <button onClick={onClick} title={title} data-tid={tid}
      className={cn('cs-press flex h-6 w-6 items-center justify-center rounded text-xs',
        active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent')}>
      {children}
    </button>
  );
}
