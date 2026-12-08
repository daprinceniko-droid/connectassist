import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase, supabaseConfigured } from '../data/supabaseClient'

interface AuthState {
  user: { id: string | null; name: string; email: string } | null
  loading: boolean
  teamStatus: 'loading' | 'assigned' | 'unassigned' | 'error'
  teamName: string | null
  teamError: string | null
  demo: boolean
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
}
const Ctx = createContext<AuthState>(null as never)
export const useAuth = () => useContext(Ctx)

const nameFrom = (email: string) => {
  const p = email.split('@')[0].split(/[._-]/)[0]
  return p ? p[0].toUpperCase() + p.slice(1) : 'there'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthState['user']>(supabaseConfigured ? null : { id: null, name: 'Pawl', email: '' })
  const [loading, setLoading] = useState(supabaseConfigured)
  const [teamStatus, setTeamStatus] = useState<AuthState['teamStatus']>(supabaseConfigured ? 'loading' : 'assigned')
  const [teamName, setTeamName] = useState<string | null>(supabaseConfigured ? null : 'The Hague')
  const [teamError, setTeamError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabaseConfigured) return
    const apply = (id?: string | null, email?: string | null) => setUser((current) => {
      if (!id || !email) return current === null ? current : null
      if (current?.id === id && current.email === email) return current
      return { id, email, name: nameFrom(email) }
    })
    supabase.auth.getSession().then(({ data }) => { apply(data.session?.user.id, data.session?.user.email); setLoading(false) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => apply(s?.user.id, s?.user.email))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabaseConfigured) {
      setTeamStatus('assigned')
      setTeamName('The Hague')
      setTeamError(null)
      return
    }
    if (!user?.id) {
      setTeamStatus('unassigned')
      setTeamName(null)
      setTeamError(null)
      return
    }

    let active = true
    setTeamStatus('loading')
    setTeamName(null)
    setTeamError(null)
    const loadTeam = async () => {
      const { data: membership, error: membershipError } = await supabase
        .from('team_members')
        .select('team_id')
        .eq('user_id', user.id)
        .maybeSingle()
      if (!active) return
      if (membershipError) {
        setTeamError(membershipError.message)
        setTeamStatus('error')
        return
      }
      if (!membership) {
        setTeamStatus('unassigned')
        return
      }

      const { data: team, error: teamError } = await supabase
        .from('teams')
        .select('name')
        .eq('id', membership.team_id)
        .single()
      if (!active) return
      if (teamError) {
        setTeamError(teamError.message)
        setTeamStatus('error')
        return
      }
      setTeamName(team.name)
      setTeamStatus('assigned')
    }
    void loadTeam()
    return () => { active = false }
  }, [user?.id])

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return error ? 'That email and password don’t match. Check both and try again.' : null
  }
  const signOut = async () => { if (supabaseConfigured) await supabase.auth.signOut() }

  return <Ctx.Provider value={{ user, loading, teamStatus, teamName, teamError, demo: !supabaseConfigured, signIn, signOut }}>{children}</Ctx.Provider>
}
