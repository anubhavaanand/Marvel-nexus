// #617: maintenance checks must see locked heroes too, so use the service-role
// client (anon RLS would silently skip them).
const { createSupabaseClient } = require('./lib/supabase')

const supabase = createSupabaseClient()

async function checkImages() {
  const { data: heroes, error } = await supabase
    .from('heroes')
    .select('id, name, alias, franchise, image_url')
    .order('alias')

  if (error) {
    console.error('Error:', error)
    process.exitCode = 1
    return
  }

  console.log('Heroes with potentially missing images:\n')
  heroes.forEach((hero) => {
    if (!hero.image_url || hero.image_url.includes('placeholder')) {
      console.log(`- ${hero.alias} (${hero.name}) - ${hero.franchise}`)
      console.log(`  Current URL: ${hero.image_url || 'NULL'}\n`)
    }
  })

  console.log(`\nTotal heroes: ${heroes.length}`)
  console.log(
    `Heroes with missing images: ${heroes.filter((h) => !h.image_url || h.image_url.includes('placeholder')).length}`,
  )
}

checkImages().catch((err) => {
  console.error('Error:', err)
  process.exitCode = 1
})
