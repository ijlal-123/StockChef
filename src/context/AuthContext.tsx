import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { User as SupabaseUser, Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { User } from '../types'
import { setActiveBusinessId, usersService } from '../lib/services'
import { swalConfig } from '../lib/sweetAlert'
import Swal from 'sweetalert2'

interface AuthContextType {
  user: SupabaseUser | null
  profile: User | null
  session: Session | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string, name: string, username: string) => Promise<void>
  signOut: () => Promise<void>
  updateProfile: (updates: Partial<User>) => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return 'Unknown error'
}

// Helper function to convert auth error messages to user-friendly text
function getAuthErrorMessage(error: unknown): string {
  const errorMessage = getErrorMessage(error)

  if (errorMessage.includes('Invalid login credentials')) {
    return 'Invalid email or password. Please check your credentials and try again.'
  }
  if (errorMessage.includes('Email not confirmed')) {
    return 'Please check your email and click the confirmation link to activate your account.'
  }
  if (errorMessage.includes('User already registered')) {
    return 'An account with this email already exists. Please sign in instead.'
  }
  if (errorMessage.includes('Password should be at least')) {
    return 'Password must be at least 6 characters long.'
  }
  if (errorMessage.includes('Invalid email')) {
    return 'Please enter a valid email address.'
  }
  if (errorMessage.includes('Too many requests')) {
    return 'Too many attempts. Please wait a few minutes before trying again.'
  }
  if (errorMessage.toLowerCase().includes('email rate limit')) {
    return 'Too many confirmation emails have been sent recently. Please wait before trying again, or configure a custom SMTP provider in Supabase Auth.'
  }
  if (errorMessage.includes('Network error')) {
    return 'Network connection issue. Please check your internet connection.'
  }
  if (errorMessage.includes('duplicate key') || errorMessage.includes('already exists')) {
    return 'That email or username is already registered.'
  }
  if (errorMessage.includes('row-level security') || errorMessage.includes('permission denied')) {
    return `Database permission issue: ${errorMessage}`
  }
  // Default fallback message
  return errorMessage || 'An unexpected error occurred. Please try again.'
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SupabaseUser | null>(null)
  const [profile, setProfile] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const profileCreationRef = useRef<Promise<User> | null>(null)

  function mapProfile(data: any): User {
    return {
      id: data.id,
      businessId: data.business_id || undefined,
      username: data.username,
      name: data.name,
      email: data.email,
      role: data.role as any,
      permissions: data.permissions || [],
      active: data.active ?? true,
      lastLogin: data.last_login ? new Date(data.last_login) : undefined,
      avatar: data.avatar || undefined
    }
  }

  async function createBusiness(name: string, ownerEmail: string) {
    const businessName = name.trim() ? `${name.trim()}'s Store` : 'StockChef POS Store'
    const businessId = crypto.randomUUID()

    const { error: businessError } = await (supabase as any)
      .from('businesses')
      .insert({
        id: businessId,
        name: businessName,
        owner_email: ownerEmail
      })

    if (businessError) {
      console.error('Business creation error:', businessError)
      throw new Error(`Failed to create business: ${businessError.message}`)
    }

    return businessId
  }

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        loadProfile(session.user)
      } else {
        setActiveBusinessId(null)
        setLoading(false)
      }
    })

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      setUser(session?.user ?? null)
      if (session?.user) {
        loadProfile(session.user)
      } else {
        setActiveBusinessId(null)
        setProfile(null)
        setLoading(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function loadProfile(authUser: SupabaseUser) {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', authUser.id)
        .single()

      if (error) {
        if (error.code === 'PGRST116') {
          const createdProfile = await getOrCreateProfile(authUser)
          setActiveBusinessId(createdProfile.businessId || null)
          setProfile(createdProfile)
          return
        }

        throw error
      }

      if (data) {
        const loadedProfile = mapProfile(data)
        setActiveBusinessId(loadedProfile.businessId || null)
        setProfile(loadedProfile)
      }
    } catch (error) {
      console.error('Error loading profile:', error)
      Swal.fire({
        icon: 'error',
        title: 'Profile Error',
        text: 'Failed to load user profile. Please try logging in again.',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 5000,
        timerProgressBar: true
      })
    } finally {
      setLoading(false)
    }
  }

  async function getOrCreateProfile(authUser: SupabaseUser, overrides?: { name?: string; username?: string }) {
    if (!profileCreationRef.current) {
      profileCreationRef.current = createProfile(authUser, overrides).finally(() => {
        profileCreationRef.current = null
      })
    }

    return profileCreationRef.current
  }

  async function createProfile(authUser: SupabaseUser, overrides?: { name?: string; username?: string }) {
    const email = authUser.email || ''
    const metadata = authUser.user_metadata || {}
    const username = overrides?.username || metadata.username || email.split('@')[0] || `user_${authUser.id.slice(0, 8)}`
    const name = overrides?.name || metadata.name || username

    const businessId = await createBusiness(name, email)
    setActiveBusinessId(businessId)

    const buildProfileInsert = (profileUsername: string) => ({
        id: authUser.id,
        business_id: businessId,
        username: profileUsername,
        name,
        email,
        role: 'admin',
        permissions: ['all_access'],
        active: true
    })

    let { data, error } = await (supabase as any)
      .from('users')
      .insert(buildProfileInsert(username))
      .select()
      .single()

    if (error?.code === '23505' && `${error.message || ''} ${error.details || ''}`.includes('username')) {
      const fallbackUsername = `${username}_${authUser.id.slice(0, 6)}`
      ;({ data, error } = await (supabase as any)
        .from('users')
        .insert(buildProfileInsert(fallbackUsername))
        .select()
        .single())
    }

    if (error) {
      console.error('Profile creation error:', error)
      throw new Error(`Failed to create user profile: ${error.message}`)
    }

    const { error: settingsError } = await (supabase as any)
      .from('app_settings')
      .upsert({
        business_id: businessId,
        store_name: name ? `${name}'s Store` : 'StockChef POS Store',
        store_email: email,
        currency: 'PKR',
        tax_rate: 0.0875,
        interface_mode: 'touch',
        theme: 'light',
        invoice_prefix: 'INV',
        invoice_counter: 1000
      }, {
        onConflict: 'business_id',
        ignoreDuplicates: true
      })

    if (settingsError && settingsError.code !== '23505') {
      console.error('Business settings creation error:', settingsError)
      throw new Error(`Failed to create business settings: ${settingsError.message}`)
    }

    return mapProfile(data)
  }

  async function signIn(email: string, password: string) {
    setLoading(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (error) throw error
      
      // Show success toast with our styled config
      swalConfig.success('Welcome back! You have successfully signed in.');
    } catch (error: any) {
      console.error('Sign in error:', error)
      setLoading(false)
      
      // Show error toast with our styled config
      swalConfig.error(`Sign In Failed: ${getAuthErrorMessage(error)}`);
      throw error
    }
  }

  async function signUp(email: string, password: string, name: string, username: string) {
    setLoading(true)
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            name,
            username,
          }
        }
      })
      if (error) throw error

      if (!data.session) {
        setLoading(false)
        swalConfig.success('Account created. Please check your email to confirm your account, then sign in.');
        return
      }

      await supabase.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token
      })

      // Create user profile in database
      if (data.user) {
        const createdProfile = await getOrCreateProfile(data.user, { name, username })
        setActiveBusinessId(createdProfile.businessId || null)
        setProfile(createdProfile)
      }
      
      setLoading(false)
      
      // Show success toast with our styled config
      swalConfig.success('Account Created! Your account has been created successfully.');
    } catch (error: any) {
      console.error('Sign up error:', error)
      setLoading(false)
      
      // Show error toast with our styled config
      swalConfig.error(`Sign Up Failed: ${getAuthErrorMessage(error)}`);
      throw error
    }
  }

  async function signOut() {
      setLoading(true)
      try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      setActiveBusinessId(null)
      
      // Show success toast with our styled config
      swalConfig.success('Signed Out! You have been successfully signed out.');
    } catch (error: any) {
      console.error('Sign out error:', error)
      setLoading(false)
      
      // Show error toast with our styled config
      swalConfig.error(`Sign Out Failed: ${getAuthErrorMessage(error)}`);
      throw error
    }
  }

  async function updateProfile(updates: Partial<User>) {
    if (!user) throw new Error('No user logged in')
    
    try {
      const updatedProfile = await usersService.update(user.id, updates)
      setActiveBusinessId(updatedProfile.businessId || null)
      setProfile(updatedProfile)
    } catch (error) {
      throw error
    }
  }

  const value = {
    user,
    profile,
    session,
    loading,
    signIn,
    signUp,
    signOut,
    updateProfile,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
