import { useAuth, loginWithRedirect } from 'zitejs/auth';
import { useNavigate } from 'react-router-dom';
import { Leaf, Grid3X3, Utensils, MousePointerClick, GitBranch } from 'lucide-react';
import { Button } from '@project/components/ui/button';

export default function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const handlePlay = () => {
    if (user) {
      navigate('/game');
    } else {
      loginWithRedirect({ redirectUrl: '/game' });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
          <span className="font-bold text-lg text-foreground flex items-center gap-2">
            <Leaf className="w-5 h-5 text-primary" />
            Genesis
          </span>
          <Button onClick={handlePlay} size="sm">Spielen</Button>
        </div>
      </header>

      <section className="relative w-full h-[70vh] min-h-[500px]">
        <img
          src="https://images.fillout.com/748717/vdhqw9sje1/generated-images/u2ddgwST7gFUyHphbumYib/img_YGKILab2s3-RSTSA.jpg"
          className="absolute inset-0 w-full h-full object-cover"
          alt="Bioluminescent organisms"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/50 to-transparent" />
        <div className="relative h-full flex flex-col justify-end px-6 py-16 max-w-4xl mx-auto text-center items-center">
          <h1 className="text-4xl md:text-6xl font-bold text-white leading-tight">
            Baue ein Ökosystem, das sich selbst am Leben hält
          </h1>
          <p className="mt-5 text-lg text-white/80 max-w-xl">
            Setze Algen. Sie werden gefressen. Setze Jäger. Sie verhungern, wenn die Beute ausgeht. Jedes Wesen bewegt sich, frisst und stirbt nach eigenen Regeln.
          </p>
          <Button onClick={handlePlay} size="lg" className="mt-8 text-lg px-10 py-6">
            Simulation starten
          </Button>
        </div>
      </section>

      <section className="border-t border-border">
        <div className="max-w-6xl mx-auto px-6 py-16 grid grid-cols-1 md:grid-cols-4 gap-8">
          {[
            { icon: Grid3X3, title: 'Großes Raster', desc: 'Hunderte Felder, auf denen Leben eigenständig wandert' },
            { icon: Utensils, title: 'Echte Nahrungskette', desc: 'Pflanze, Pflanzenfresser, Jäger, Zersetzer — ohne Futter stirbt alles' },
            { icon: MousePointerClick, title: 'Klicker-Kreislauf', desc: 'Leben erzeugt Biomasse, Biomasse rüstet den Klicker, der Klicker erzeugt DNA' },
            { icon: GitBranch, title: 'Evolutionsbaum', desc: 'Über 10 Arten, je in mehreren Entwicklungsstufen' },
          ].map(f => (
            <div key={f.title} className="flex flex-col gap-2">
              <f.icon className="w-7 h-7 text-primary" />
              <span className="font-semibold text-foreground">{f.title}</span>
              <span className="text-sm text-muted-foreground">{f.desc}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
