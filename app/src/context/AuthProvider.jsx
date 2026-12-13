import { useState } from 'react'
import { AuthContext } from './authContext'
import { loginRequest } from '../services/api'

const STORAGE_KEY = 'sgrid_session'

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY))
  } catch {
    return null
  }
}

export default function AuthProvider({ children }) {
  // Function pass korechhi, tai page load e shudhu ekbar localStorage pore
  const [session, setSession] = useState(loadSession)

  async function login(email, password) {
    const data = await loginRequest(email, password) // { token, user }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    setSession(data)
    return data.user
  }

  function logout() {
    localStorage.removeItem(STORAGE_KEY)
    setSession(null)
  }

  const value = {
    user: session?.user ?? null,
    token: session?.token ?? null,
    login,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}