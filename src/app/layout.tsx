import type { Metadata, Viewport } from 'next'
import { Inter, Orbitron, Roboto_Mono } from 'next/font/google'
import './globals.css'
import Navbar from '@/components/Navbar'

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
})

const orbitron = Orbitron({
  variable: '--font-orbitron-next',
  subsets: ['latin'],
  display: 'swap',
})

const robotoMono = Roboto_Mono({
  variable: '--font-roboto-mono-next',
  subsets: ['latin'],
  display: 'swap',
})

// #605: a malformed NEXT_PUBLIC_SITE_URL (no scheme, stray whitespace) made
// `new URL()` throw at module load and take down every page. Fall back instead.
function resolveSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '')
  if (raw) {
    try {
      return new URL(raw.trim()).origin
    } catch {
      console.warn(`Ignoring invalid NEXT_PUBLIC_SITE_URL: ${JSON.stringify(raw)}`)
    }
  }
  return 'https://multiversearchive.vercel.app'
}

const SITE_URL: string = resolveSiteUrl()

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Multiverse Archive | Hero Database',
  description:
    'Explore heroes across the Multiverse — Marvel, DC, Anime and beyond. Powers, timelines, and canon events from every universe.',
  keywords: ['Heroes', 'Marvel', 'DC', 'Anime', 'Multiverse', 'Database'],
  authors: [{ name: 'Multiverse Archive' }],
  openGraph: {
    title: 'Multiverse Archive | Hero Database',
    description: 'Explore heroes across the Multiverse — Marvel, DC, Anime and beyond.',
    type: 'website',
    siteName: 'Multiverse Archive',
    images: [
      {
        url: '/og-image.svg',
        width: 1200,
        height: 630,
        alt: 'Multiverse Archive | Hero Database',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Multiverse Archive',
    description: 'The Ultimate Hero Database',
    images: ['/og-image.svg'],
  },
  alternates: { canonical: '/' },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
    },
  },
}

export const viewport: Viewport = {
  themeColor: '#000000',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${inter.variable} ${orbitron.variable} ${robotoMono.variable} antialiased min-h-screen bg-[var(--bg)] text-[var(--fg)]`}
      >
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-md focus:bg-[var(--accent)] focus:text-white focus:outline-none"
        >
          Skip to content
        </a>
        <Navbar />
        <div id="main" tabIndex={-1} className="relative z-10 pt-16 outline-none">
          {children}
        </div>
        <footer className="relative z-10 border-t border-[var(--border)] py-6 px-4 text-center text-xs text-[var(--muted)]">
          <p>&copy; {new Date().getFullYear()} Multiverse Archive. All rights reserved. </p>
          <p className="mt-2">
            This product uses the TMDB API but is not endorsed or certified by TMDB.{' '}
            <a
              href="https://www.themoviedb.org"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[var(--accent)] transition-colors"
            >
              Powered by The Movie Database
            </a>
          </p>
        </footer>
      </body>
    </html>
  )
}
