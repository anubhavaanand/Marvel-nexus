'use client'

import { useEffect, useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { FRANCHISE_VALUES } from '@/lib/hero-update'
import {
  HERO_UPDATE_MAX_STRING_LENGTH,
  HERO_UPDATE_MAX_ARRAY_ITEMS,
  HERO_UPDATE_MAX_ARRAY_ITEM_LENGTH,
} from '@/lib/hero-update-guard'
import {
  Pencil,
  Trash2,
  Search,
  Save,
  X,
  Loader2,
  Image as ImageIcon,
  AlertTriangle,
} from 'lucide-react'
import Image from 'next/image'
import type { Hero } from '@/lib/supabase'
import { updateHeroAction, deleteHeroAction, createHeroAction } from '@/app/actions/admin'

interface HeroManagerProps {
  initialHeroes: Hero[]
  /** Called after a hero is created, updated or deleted (#596). */
  onChanged?: () => void
}

export default function HeroManager({ initialHeroes, onChanged }: HeroManagerProps) {
  const [heroes, setHeroes] = useState<Hero[]>(initialHeroes)
  const [searchQuery, setSearchQuery] = useState('')
  const [editingHero, setEditingHero] = useState<Hero | null>(null)
  const editFormRef = useRef<HTMLDivElement>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({})
  const [inFlightIds, setInFlightIds] = useState<Set<string>>(new Set())
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [newPower, setNewPower] = useState('')
  const [newWeakness, setNewWeakness] = useState('')
  const [visibleCount, setVisibleCount] = useState(50)
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(() => new Set())
  const [lastInitialHeroes, setLastInitialHeroes] = useState(initialHeroes)
  // #445: follow refreshed server props (router.refresh after seeding). This is
  // React's adjust-state-during-render pattern; it is skipped while an edit is
  // open so unsaved changes are never clobbered.
  if (!editingHero && initialHeroes !== lastInitialHeroes) {
    setLastInitialHeroes(initialHeroes)
    setHeroes(initialHeroes)
  }

  const handleSave = async () => {
    if (!editingHero) return

    setIsSaving(true)
    setSaveError(null)
    const isNew = !editingHero.id
    if (!isNew) setInFlightIds((prev) => new Set(prev).add(editingHero.id))
    try {
      const payload = {
        alias: editingHero.alias,
        name: editingHero.name,
        // #548: a stored NULL is valid; the form shows it as an empty string,
        // which the sanitizer would reject for origin_world.
        image_url: editingHero.image_url ?? '',
        franchise: editingHero.franchise,
        origin_world: editingHero.origin_world ?? '',
        is_locked_content: editingHero.is_locked_content,
        actor_name: editingHero.actor_name,
        powers: editingHero.powers ?? [],
        weaknesses: editingHero.weaknesses ?? [],
      }
      const result = isNew
        ? await createHeroAction(payload)
        : await updateHeroAction(editingHero.id, payload)

      // #819: the action reports why it failed; surface that instead of a generic notice.
      if (result.ok) {
        const saved = result.hero
        setHeroes((prev) =>
          isNew ? [saved, ...prev] : prev.map((h) => (h.id === saved.id ? saved : h)),
        )
        setEditingHero(null)
        onChanged?.()
      } else {
        setSaveError(
          `Save failed (${result.kind}) — ${result.message} Your edits are preserved and the form is still open.`,
        )
      }
    } catch (error) {
      console.error('Failed to save hero:', error)
      setSaveError('Save failed — your edits are preserved and the form is still open.')
    }
    setIsSaving(false)
    if (!isNew) {
      setInFlightIds((prev) => {
        const next = new Set(prev)
        next.delete(editingHero.id)
        return next
      })
    }
  }

  const handleDelete = async (id: string) => {
    if (inFlightIds.has(id)) return
    if (deleteConfirm !== id) {
      // starting a confirm on another row cancels the previous one
      setDeleteConfirm(id)
      return
    }

    setInFlightIds((prev) => new Set(prev).add(id))
    setDeleteErrors((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    try {
      const success = await deleteHeroAction(id)
      if (success) {
        setHeroes((prev) => prev.filter((h) => h.id !== id))
        setDeleteConfirm(null)
        onChanged?.()
      } else {
        setDeleteErrors((prev) => ({
          ...prev,
          [id]: 'Delete did not land — the row is still visible.',
        }))
        setDeleteConfirm(null)
      }
    } catch (error) {
      console.error('Failed to delete hero:', error)
      setDeleteErrors((prev) => ({ ...prev, [id]: 'Delete failed — the row is still visible.' }))
      setDeleteConfirm(null)
    } finally {
      setInFlightIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }

  // Reset the pending delete confirmation when the search query or edited row
  // changes, using the documented render-time adjustment pattern (no setState
  // inside effects, no ref reads during render).
  const [prevResetCtx, setPrevResetCtx] = useState({
    searchQuery,
    editingId: editingHero?.id ?? '',
  })
  if (
    prevResetCtx.searchQuery !== searchQuery ||
    prevResetCtx.editingId !== (editingHero?.id ?? '')
  ) {
    setPrevResetCtx({ searchQuery, editingId: editingHero?.id ?? '' })
    setDeleteConfirm(null)
    setVisibleCount(50)
  }

  const filteredHeroes = heroes.filter(
    (h) =>
      h.alias.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.franchise.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (h.actor_name ?? '').toLowerCase().includes(searchQuery.toLowerCase()),
  )

  // #817: dialog semantics — focus the first field on open, Escape closes,
  // and focus returns to whatever opened the panel.
  useEffect(() => {
    if (!editingHero) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const firstField = editFormRef.current?.querySelector<HTMLElement>('input, select, textarea')
    firstField?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setEditingHero(null)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previouslyFocused?.focus?.()
    }
  }, [editingHero])

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
          <input
            type="text"
            placeholder="Search heroes..."
            aria-label="Search heroes"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-neutral-900/50 border border-neutral-700 rounded-lg text-white focus:border-cyan-500 font-mono text-sm"
          />
        </div>
        <Badge variant="outline" className="h-10 px-4 border-cyan-500/30 text-cyan-400 font-mono">
          {filteredHeroes.length} Heroes
        </Badge>
        <Button
          className="bg-cyan-600 hover:bg-cyan-700 text-white"
          onClick={() => {
            // #427: never carry the previous hero's unsubmitted inputs over.
            setNewPower('')
            setNewWeakness('')
            setEditingHero({
              id: '',
              name: '',
              alias: '',
              slug: '',
              franchise: 'MCU',
              origin_world: '',
              powers: [],
              weaknesses: [],
              image_url: '',
              is_locked_content: false,
            })
          }}
        >
          Add Hero
        </Button>
      </div>

      {saveError && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-red-500/50 bg-red-950/30 text-red-300 text-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{saveError}</span>
          </div>
          <button
            onClick={() => setSaveError(null)}
            className="text-red-400 hover:text-red-200 shrink-0"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Edit Modal / Form */}
      <AnimatePresence>
        {editingHero && (
          <motion.div
            ref={editFormRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="hero-edit-dialog-title"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-8 overflow-hidden"
          >
            <div className="bg-neutral-800/80 border border-cyan-500/30 rounded-xl p-6 space-y-4 shadow-2xl shadow-black/50">
              <div className="flex items-center justify-between mb-2">
                <h3 id="hero-edit-dialog-title" className="text-lg font-orbitron text-cyan-400">
                  {editingHero.id ? 'Edit Hero' : 'Add Hero'}
                </h3>
                <Button
                  size="icon"
                  variant="ghost"
                  className="min-h-11 min-w-11"
                  onClick={() => setEditingHero(null)}
                  aria-label="Close edit form"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label htmlFor="hero-alias" className="text-xs text-neutral-400">
                    Alias (Hero Name)
                  </label>
                  <input
                    id="hero-alias"
                    required
                    maxLength={HERO_UPDATE_MAX_STRING_LENGTH}
                    value={editingHero.alias}
                    onChange={(e) => setEditingHero({ ...editingHero, alias: e.target.value })}
                    className="w-full p-2 bg-black/40 border border-neutral-700 rounded text-white"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="hero-name" className="text-xs text-neutral-400">
                    Real Name
                  </label>
                  <input
                    id="hero-name"
                    required
                    maxLength={HERO_UPDATE_MAX_STRING_LENGTH}
                    value={editingHero.name}
                    onChange={(e) => setEditingHero({ ...editingHero, name: e.target.value })}
                    className="w-full p-2 bg-black/40 border border-neutral-700 rounded text-white"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="hero-image" className="text-xs text-neutral-400">
                    Image URL
                  </label>
                  <input
                    id="hero-image"
                    inputMode="url"
                    maxLength={HERO_UPDATE_MAX_STRING_LENGTH}
                    value={editingHero.image_url ?? ''}
                    onChange={(e) => setEditingHero({ ...editingHero, image_url: e.target.value })}
                    className="w-full p-2 bg-black/40 border border-neutral-700 rounded text-white font-mono text-xs"
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="hero-franchise" className="text-xs text-neutral-400">
                    Franchise
                  </label>
                  <select
                    id="hero-franchise"
                    value={editingHero.franchise}
                    onChange={(e) => setEditingHero({ ...editingHero, franchise: e.target.value })}
                    className="w-full p-2 bg-black/40 border border-neutral-700 rounded text-white"
                  >
                    {FRANCHISE_VALUES.map((franchise) => (
                      <option key={franchise} value={franchise}>
                        {franchise}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label htmlFor="hero-origin" className="text-xs text-neutral-400">
                    Origin World
                  </label>
                  <input
                    id="hero-origin"
                    maxLength={HERO_UPDATE_MAX_STRING_LENGTH}
                    value={editingHero.origin_world ?? ''}
                    onChange={(e) =>
                      setEditingHero({ ...editingHero, origin_world: e.target.value })
                    }
                    className="w-full p-2 bg-black/40 border border-neutral-700 rounded text-white"
                  />
                </div>
                <div className="space-y-2">
                  <label
                    htmlFor="hero-locked"
                    className="text-xs text-neutral-400 flex items-center gap-2"
                  >
                    Locked Content
                    <input
                      id="hero-locked"
                      type="checkbox"
                      checked={editingHero.is_locked_content ?? false}
                      onChange={(e) =>
                        setEditingHero({ ...editingHero, is_locked_content: e.target.checked })
                      }
                      className="w-4 h-4 bg-black/40 border border-neutral-700 rounded text-cyan-500 focus:ring-cyan-500"
                    />
                  </label>
                </div>
                <div className="space-y-2">
                  <label htmlFor="hero-actor" className="text-xs text-neutral-400">
                    Actor Name
                  </label>
                  <input
                    id="hero-actor"
                    value={editingHero.actor_name ?? ''}
                    onChange={(e) =>
                      // #690: clearing the field sends null so the update stores NULL,
                      // not an empty string.
                      setEditingHero({ ...editingHero, actor_name: e.target.value || null })
                    }
                    className="w-full p-2 bg-black/40 border border-neutral-700 rounded text-white"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="space-y-1">
                  <label htmlFor="hero-powers" className="text-xs text-neutral-400">
                    Powers
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {(editingHero.powers ?? []).map((power, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-2 px-2 py-1 bg-neutral-700/50 border border-neutral-600 rounded text-xs text-neutral-300"
                      >
                        {power}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault()
                            setEditingHero({
                              ...editingHero,
                              powers: (editingHero.powers ?? []).filter((_, j) => j !== i),
                            })
                          }}
                          className="hover:text-red-400"
                          aria-label={`Remove power ${power}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      id="hero-powers-input"
                      maxLength={HERO_UPDATE_MAX_ARRAY_ITEM_LENGTH}
                      value={newPower}
                      onChange={(e) => setNewPower(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          const val = newPower.trim()
                          if (
                            val &&
                            (editingHero.powers ?? []).length < HERO_UPDATE_MAX_ARRAY_ITEMS &&
                            !(editingHero.powers ?? []).includes(val)
                          ) {
                            setEditingHero({
                              ...editingHero,
                              powers: [...(editingHero.powers ?? []), val],
                            })
                            setNewPower('')
                          }
                        }
                      }}
                      placeholder="Add power… Enter to add"
                      className="w-full p-2 bg-black/40 border border-neutral-700 rounded text-white text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label htmlFor="hero-weaknesses" className="text-xs text-neutral-400">
                    Weaknesses
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {(editingHero.weaknesses ?? []).map((weakness, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-2 px-2 py-1 bg-neutral-700/50 border border-neutral-600 rounded text-xs text-neutral-300"
                      >
                        {weakness}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault()
                            setEditingHero({
                              ...editingHero,
                              weaknesses: (editingHero.weaknesses ?? []).filter((_, j) => j !== i),
                            })
                          }}
                          className="hover:text-red-400"
                          aria-label={`Remove weakness ${weakness}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      id="hero-weaknesses-input"
                      maxLength={HERO_UPDATE_MAX_ARRAY_ITEM_LENGTH}
                      value={newWeakness}
                      onChange={(e) => setNewWeakness(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          const val = newWeakness.trim()
                          if (
                            val &&
                            (editingHero.weaknesses ?? []).length < HERO_UPDATE_MAX_ARRAY_ITEMS &&
                            !(editingHero.weaknesses ?? []).includes(val)
                          ) {
                            setEditingHero({
                              ...editingHero,
                              weaknesses: [...(editingHero.weaknesses ?? []), val],
                            })
                            setNewWeakness('')
                          }
                        }
                      }}
                      placeholder="Add weakness… Enter to add"
                      className="w-full p-2 bg-black/40 border border-neutral-700 rounded text-white text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 mt-4">
                <Button variant="outline" onClick={() => setEditingHero(null)}>
                  Cancel
                </Button>
                <Button
                  className="bg-cyan-600 hover:bg-cyan-700 text-white"
                  onClick={handleSave}
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4 mr-2" />
                  )}
                  Save Changes
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* List — role=table so screen readers get row/column structure (#540). */}
      <div
        className="border border-white/5 rounded-xl overflow-hidden bg-black/20"
        role="table"
        aria-label="Heroes"
      >
        <div
          className="grid grid-cols-[auto_1fr_1fr_1fr_auto] gap-4 p-4 text-xs font-mono text-neutral-500 border-b border-white/5 uppercase tracking-wider"
          role="row"
        >
          <div className="w-12 text-center" role="columnheader">
            Img
          </div>
          <div role="columnheader">Alias</div>
          <div className="hidden sm:block" role="columnheader">
            Name
          </div>
          <div className="hidden sm:block" role="columnheader">
            Franchise
          </div>
          <div className="text-right" role="columnheader">
            Actions
          </div>
        </div>

        <div
          className="divide-y divide-white/5 max-h-[600px] overflow-y-auto custom-scrollbar"
          role="rowgroup"
        >
          {filteredHeroes.slice(0, visibleCount).map((hero) => (
            <div
              key={hero.id}
              role="row"
              className="grid grid-cols-[auto_1fr_1fr_1fr_auto] gap-4 p-4 items-center hover:bg-white/5 transition-colors group"
            >
              <div
                className="w-12 h-12 relative rounded overflow-hidden bg-neutral-800"
                role="cell"
              >
                {/* #578: a dead image_url must not show the browser's broken-image icon. */}
                {hero.image_url && !brokenThumbs.has(hero.id) ? (
                  <Image
                    src={hero.image_url}
                    alt={hero.alias}
                    fill
                    sizes="48px"
                    loading="lazy"
                    decoding="async"
                    className="object-cover"
                    onError={() =>
                      setBrokenThumbs((prev) => {
                        const next = new Set(prev)
                        next.add(hero.id)
                        return next
                      })
                    }
                  />
                ) : (
                  <ImageIcon className="w-5 h-5 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-neutral-600" />
                )}
              </div>

              <div className="font-bold text-white font-orbitron truncate" role="cell">
                {hero.alias}
              </div>

              <div className="hidden sm:block text-neutral-400 text-sm truncate" role="cell">
                {hero.name}
              </div>

              <div className="hidden sm:block" role="cell">
                <Badge variant="outline" className="border-white/10 text-neutral-400">
                  {hero.franchise}
                </Badge>
              </div>

              <div className="flex items-center gap-2 justify-end" role="cell">
                <Button
                  size="icon"
                  variant="ghost"
                  className="min-h-11 min-w-11 h-8 w-8 text-neutral-400 hover:text-cyan-400 hover:bg-cyan-950/30"
                  onClick={() => {
                    // #427: clear unsubmitted inputs from the previous hero.
                    setNewPower('')
                    setNewWeakness('')
                    setEditingHero(hero)
                  }}
                  disabled={inFlightIds.has(hero.id)}
                  aria-label={`Edit ${hero.alias}`}
                >
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className={`min-h-11 min-w-11 h-8 w-8 ${deleteConfirm === hero.id ? 'text-red-500 bg-red-950/30 ring-1 ring-red-500' : 'text-neutral-400 hover:text-red-400 hover:bg-red-950/30'}`}
                  onClick={() => handleDelete(hero.id)}
                  disabled={inFlightIds.has(hero.id)}
                  aria-label={
                    deleteConfirm === hero.id
                      ? `Confirm delete ${hero.alias}`
                      : `Delete ${hero.alias}`
                  }
                >
                  {deleteConfirm === hero.id ? (
                    inFlightIds.has(hero.id) ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <>
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                        <span className="sr-only">Confirm delete</span>
                      </>
                    )
                  ) : (
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  )}
                </Button>
                <div aria-live="polite" aria-atomic="true" className="sr-only">
                  {deleteConfirm === hero.id ? `Confirm delete ${hero.alias}` : ''}
                </div>
                {deleteErrors[hero.id] && (
                  <span className="text-xs text-red-400 pr-2" title={deleteErrors[hero.id]}>
                    {deleteErrors[hero.id]}
                  </span>
                )}
              </div>
            </div>
          ))}

          {visibleCount < filteredHeroes.length && (
            <div className="p-4 text-center border-t border-white/5">
              <Button
                variant="outline"
                onClick={() => setVisibleCount((c) => Math.min(c + 50, filteredHeroes.length))}
                aria-label="Show more heroes"
              >
                Show more ({filteredHeroes.length - visibleCount} remaining)
              </Button>
            </div>
          )}

          {filteredHeroes.length === 0 && (
            <div className="p-8 text-center text-neutral-500">
              No heroes found matching your search.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
