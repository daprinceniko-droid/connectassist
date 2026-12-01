import type { PaletteId } from '../lib/palettes'
import { supabase } from './supabaseClient'

export async function loadPalettePreference(userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('user_preferences')
    .select('palette_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data?.palette_id ?? null
}

export async function savePalettePreference(userId: string, paletteId: PaletteId): Promise<void> {
  const { error } = await supabase
    .from('user_preferences')
    .upsert({ user_id: userId, palette_id: paletteId })
  if (error) throw new Error(error.message)
}
