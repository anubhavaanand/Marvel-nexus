// #617: maintenance checks must see locked heroes too, so use the service-role
// client (anon RLS would silently skip them).
const { createSupabaseClient } = require('./lib/supabase')

const supabase = createSupabaseClient()

async function checkAliases() {
  console.log('🔍 Fetching all hero aliases from database...\n')

  const { data, error } = await supabase
    .from('heroes')
    .select('id, alias, name, franchise, image_url')
    .order('alias')

  if (error) {
    console.error('❌ Error fetching heroes:', error.message)
    process.exitCode = 1
    return
  }

  console.log(`Found ${data.length} heroes in the database:\n`)

  // Group by franchise
  const byFranchise = {}
  data.forEach((hero) => {
    if (!byFranchise[hero.franchise]) {
      byFranchise[hero.franchise] = []
    }
    byFranchise[hero.franchise].push(hero)
  })

  // Display by franchise
  Object.keys(byFranchise)
    .sort()
    .forEach((franchise) => {
      console.log(`\n📁 ${franchise}:`)
      console.log('='.repeat(60))
      byFranchise[franchise].forEach((hero) => {
        // #618: whether a host is a broken image is decided by the shared
        // allowlist, not a 'wikia' substring — static.wikia.nocookie.net is
        // an accepted host.
        const imageStatus = hero.image_url
          ? isAllowedImageUrl(hero.image_url)
            ? '✅'
            : '⚠️  (not an allowed host)'
          : '❌ (No Image)'
        console.log(`  ${imageStatus} "${hero.alias}" - ${hero.name}`)
      })
    })

  console.log('\n\n' + '='.repeat(60))
  console.log(`Total: ${data.length} heroes`)
  console.log('='.repeat(60))

  // Check for image URLs the app would reject (#618).
  console.log('\n🔍 Checking for disallowed image URLs...\n')
  const brokenImages = data.filter((h) => h.image_url && !isAllowedImageUrl(h.image_url))

  if (brokenImages.length > 0) {
    console.log(`Found ${brokenImages.length} heroes with disallowed image URLs:\n`)
    brokenImages.forEach((hero) => {
      console.log(`  - "${hero.alias}" (${hero.name})`)
      console.log(`    URL: ${hero.image_url}\n`)
    })
  }
}

checkAliases().catch((err) => {
  console.error('❌ Unexpected error:', err)
  process.exitCode = 1
})
