/**
 * Emits a JSON-LD block for search engines. Escapes `<` so a string that
 * contains `</script>` cannot break out of the script tag (#556).
 */
export default function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, '\\u003c'),
      }}
    />
  )
}
