export type WeaponArtKind =
  | 'hammer' | 'wrecking' | 'grenade' | 'dynamite' | 'firebomb'
  | 'rocket' | 'airbomb' | 'cluster' | 'meteor' | 'nuke';

export default function WeaponArt({ kind, className = '' }: { kind: WeaponArtKind; className?: string }) {
  const common = 'fill-none stroke-[2.2] stroke-linecap-round stroke-linejoin-round';
  return (
    <svg viewBox="0 0 96 64" role="img" aria-label={`${kind} weapon preview`} className={className}>
      <defs>
        <linearGradient id={`plate-${kind}`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#24201a" />
          <stop offset="1" stopColor="#090a0c" />
        </linearGradient>
        <linearGradient id={`steel-${kind}`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#f5c66a" />
          <stop offset=".45" stopColor="#9a7040" />
          <stop offset="1" stopColor="#4a3a29" />
        </linearGradient>
        <filter id={`glow-${kind}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.8" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      <rect x="1" y="1" width="94" height="62" rx="5" fill={`url(#plate-${kind})`} stroke="#3b352b" />
      <path d="M8 51h80M8 44h80M8 37h80M16 9v46M24 9v46M32 9v46M40 9v46M48 9v46M56 9v46M64 9v46M72 9v46M80 9v46" stroke="#a47a43" strokeOpacity=".12" />
      <path d="M8 8h15M8 8v15M88 56H73M88 56V41" stroke="#e8a949" strokeWidth="2" />

      <g className={common} stroke={`url(#steel-${kind})`}>
        {kind === 'hammer' && (
          <>
            <path d="M34 48L57 25" strokeWidth="7" /><path d="M29 19h28l5 7-5 7H29z" fill="#3a3328" strokeWidth="2" />
            <path d="M24 31l10-10M18 24l7-7" stroke="#e8a949" strokeWidth="1.5" />
          </>
        )}
        {kind === 'wrecking' && (
          <>
            <path d="M18 14c20 1 34 10 48 27" stroke="#9a7040" strokeWidth="4" />
            <circle cx="61" cy="44" r="13" fill="#17191b" stroke="#e8a949" />
            <path d="M55 36c6-4 12-1 15 4" stroke="#5d4c36" />
          </>
        )}
        {kind === 'grenade' && (
          <>
            <circle cx="48" cy="37" r="16" fill="#26271f" /><path d="M47 21v-6h9" /><path d="M57 16l5 5" />
            <path d="M36 34c2-5 7-8 12-8M59 42c-3 5-8 7-13 7" stroke="#e8a949" strokeWidth="1" />
          </>
        )}
        {kind === 'dynamite' && (
          <>
            <path d="M28 47l13-31M50 47l13-31" stroke="#a43d2d" strokeWidth="10" />
            <path d="M41 16l22 9M63 25c5-8 11-8 15-14" stroke="#e8a949" />
            <path d="M78 11l4-4" stroke="#ffb347" filter={`url(#glow-${kind})`} />
          </>
        )}
        {kind === 'firebomb' && (
          <>
            <path d="M48 51c-11-7-10-16-2-22 1 7 6 7 8 1 7 7 8 14-6 21z" fill="#c85c28" stroke="#ffb347" filter={`url(#glow-${kind})`} />
            <path d="M38 52c-9-3-14-10-14-18M58 52c9-3 14-10 14-18" stroke="#9a7040" strokeWidth="3" />
          </>
        )}
        {kind === 'rocket' && (
          <>
            <path d="M29 49l9-25 10-13 10 13 9 25z" fill="#303238" stroke="#d1b37a" />
            <path d="M48 11v38M38 24h20M39 49l-9 7M57 49l9 7" />
            <circle cx="48" cy="31" r="5" fill="#e8a949" stroke="#ffcf73" />
          </>
        )}
        {kind === 'airbomb' && (
          <>
            <ellipse cx="48" cy="34" rx="27" ry="10" fill="#33363a" stroke="#b89b63" />
            <circle cx="48" cy="34" r="8" fill="#17191b" />
            <path d="M21 34l-11 12M75 34l11 12M48 24V15" />
            <path d="M18 46h60" stroke="#e8a949" strokeWidth="1" strokeDasharray="3 4" />
          </>
        )}
        {kind === 'cluster' && (
          <>
            {[ [38,31], [53,24], [60,39], [43,47], [27,40] ].map(([x,y], i) => (
              <circle key={i} cx={x} cy={y} r="8" fill="#303238" stroke="#d1b37a" />
            ))}
            <path d="M48 16v-7M44 12l8 8M52 12l-8 8" stroke="#ffb347" />
          </>
        )}
        {kind === 'meteor' && (
          <>
            <circle cx="52" cy="42" r="18" fill="#4a3525" stroke="#e8a949" />
            <path d="M20 20l27 13M13 31l29 8M25 10l26 18" stroke="#c85c28" strokeWidth="5" filter={`url(#glow-${kind})`} />
            <circle cx="47" cy="37" r="4" fill="#17191b" /><circle cx="59" cy="47" r="3" fill="#17191b" />
          </>
        )}
        {kind === 'nuke' && (
          <>
            <circle cx="48" cy="34" r="18" fill="#222d2a" stroke="#e8a949" />
            <circle cx="48" cy="34" r="7" fill="#e8a949" stroke="#ffcf73" filter={`url(#glow-${kind})`} />
            <path d="M48 16v11M48 41v11M30 34h11M55 34h11M35 21l8 8M53 39l8 8M61 21l-8 8M43 39l-8 8" />
            <path d="M48 52c-10 8-20 4-23-3M48 52c10 8 20 4 23-3" stroke="#65a697" strokeWidth="1.5" strokeDasharray="2 3" />
          </>
        )}
      </g>
    </svg>
  );
}
