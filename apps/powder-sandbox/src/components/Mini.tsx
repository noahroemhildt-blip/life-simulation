import { cn } from '@project/components/lib/utils';

/** Kleiner quadratischer Symbolknopf (Werkzeugleisten unten und rechts) */
export default function Mini({ children, onClick, title, active }: { children: React.ReactNode; onClick: () => void; title: string; active?: boolean }) {
  return (
    <button onClick={onClick} title={title}
      className={cn('cs-press cs-touch flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs',
        active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent')}>
      {children}
    </button>
  );
}
