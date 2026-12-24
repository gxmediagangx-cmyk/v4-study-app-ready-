import type { Metadata, Viewport } from 'next';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import './globals.css';

export const viewport: Viewport = {
  themeColor: '#080D18',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'Ruvo — Daily Study, Prayers & Progress Tracker',
  description:
    'Offline-first daily tracker for study goals, the five Muslim prayers, physical activity, daily review videos, and long-term progress graphs with cloud sync.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Ruvo',
  },
  icons: {
    icon: [
      { url: '/ruvo-icon-192-v2.png', sizes: '192x192', type: 'image/png' },
      { url: '/ruvo-icon-512-v2.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/ruvo-icon-192-v2.png',
    apple: '/ruvo-apple-icon-v2.png',
  },
  openGraph: {
    title: 'Ruvo — Daily Study, Prayers & Progress Tracker',
    description:
      'Offline-first daily tracker for study goals, the five Muslim prayers, physical activity, daily review videos, and long-term progress graphs with cloud sync.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ruvo — Daily Study, Prayers & Progress Tracker',
    description:
      'Offline-first daily tracker for study goals, the five Muslim prayers, physical activity, daily review videos, and long-term progress graphs with cloud sync.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var root=document.documentElement;var m=localStorage.getItem('ruvo_theme_v1')||localStorage.getItem('mizan_theme_v1');var raw=localStorage.getItem('ruvo_surface_theme_v1');var map={midnight:'obsidian-blue',obsidian:'graphite-silver',forest:'deep-forest',dusk:'midnight-violet',burgundy:'burgundy-noir',ocean:'dark-teal',espresso:'espresso-bronze',slate:'arctic-blue',daylight:'cloud-white',paper:'warm-paper',nordic:'cloud-white',matcha:'warm-paper',apricot:'warm-paper',lavender:'cloud-white',rosewood:'warm-paper',seafoam:'cloud-white'};var valid=['obsidian-blue','graphite-silver','deep-forest','midnight-violet','burgundy-noir','dark-teal','espresso-bronze','arctic-blue','ember-noir','jade-shadow','orchid-night','rosewood-night','deep-petrol','golden-dusk','championship-gold','knockout-crimson','venom-emerald','cyber-cobalt','phantom-violet','volcanic-blaze','arctic-mint','tokyo-neon-rose','titanium-monochrome','volt-acid-lime','royal-sapphire','solar-amber','synthwave-fuchsia','hyper-cyan','shadow-indigo','molten-magma','neon-coral','electric-mint','laser-canary','sahara-sand','tactical-olive','nordic-slate','velvet-ruby','antique-bronze','imperial-jade','astral-lilac','doctor-doom','iron-man-mark-7','iron-man-mark-85','cloud-white','warm-paper','porcelain-blue','sage-linen','rose-blush','lilac-haze','apricot-cream','soft-lemon'];var light=['cloud-white','warm-paper','porcelain-blue','sage-linen','rose-blush','lilac-haze','apricot-cream','soft-lemon'];var s=(raw&&valid.indexOf(raw)!==-1)?raw:(raw&&map[raw]?map[raw]:null);var isLight=(s&&light.indexOf(s)!==-1)||(!s&&m==='light');var surf=s||(isLight?'cloud-white':'obsidian-blue');if(isLight){root.classList.remove('dark');}else{root.classList.add('dark');}root.setAttribute('data-surface',surf);var fs=localStorage.getItem('ruvo_font_scale_v1');if(fs==='comfortable'||fs==='large'){root.setAttribute('data-font-scale',fs);}var fw=localStorage.getItem('ruvo_font_weight_v1');if(fw==='medium'||fw==='bold'){root.setAttribute('data-font-weight',fw);}}catch(e){document.documentElement.classList.add('dark');document.documentElement.setAttribute('data-surface','obsidian-blue');}window.__pwa_prompt=null;window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__pwa_prompt=e;window.dispatchEvent(new CustomEvent('pwa-prompt-available'));});window.addEventListener('appinstalled',function(){window.__pwa_prompt=null;window.dispatchEvent(new Event('pwa-installed'));});})();`,
          }}
        />
      </head>
      <body
        className="min-h-screen bg-[#F5F7FB] text-slate-900 dark:bg-[#080D18] dark:text-slate-100 selection:bg-violet-200 selection:text-violet-950 dark:selection:bg-violet-900 dark:selection:text-violet-100"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
