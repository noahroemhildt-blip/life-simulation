import { cn } from '@project/components/lib/utils';

/** Kleiner quadratischer Symbolknopf (Werkzeugleisten unten und rechts) */
export default function Mini({ children, onClick, title, active }: { children: React.ReactNode; onClick: () => void; title: string; active?: boolean }) {
  return (
    <button onClick={onClick} title={title}
      className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-base [&_svg]:h-5 [&_svg]:w-5 [&_span]:text-xs transition-colors',
        active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent')}>
      {children}
    </button>
  );
}
