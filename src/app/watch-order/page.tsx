import type { Metadata } from 'next'
import WatchOrderClient from '@/components/watch-order/WatchOrderClient'
import JsonLd from '@/components/JsonLd'
import { watchOrderData } from '@/components/watch-order/data'

export const metadata: Metadata = {
  title: 'Watch Order | Multiverse Archive',
  description:
    'The complete guide to watching the MCU and DC Universe in perfect chronological or release order.',
  openGraph: {
    title: 'Watch Order | Multiverse Archive',
    description: 'Watch the MCU and DC Universe in perfect order — chronological or release.',
    images: ['/og-image.svg'],
  },
  alternates: { canonical: '/watch-order' },
  twitter: {
    card: 'summary',
    title: 'Watch Order | Multiverse Archive',
    description: 'Watch the MCU and DC Universe in perfect order.',
  },
}

export default function WatchOrderPage() {
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: 'MCU & DC Watch Order',
          numberOfItems: watchOrderData.length,
          itemListElement: watchOrderData.map((item, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: item.title,
          })),
        }}
      />
      <WatchOrderClient items={watchOrderData} />
    </>
  )
}
