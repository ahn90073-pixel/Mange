import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { adminApi } from '../api/client'

const DashboardContext = createContext(null)

const emptyData = { dashboard: null }

export function DashboardProvider({ children, user }) {
  const [loading, setLoading] = useState(false)
  const [dataReady, setDataReady] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [data, setData] = useState(emptyData)
  const [toast, setToast] = useState(null)
  const hasLoadedData = useRef(false)

  const showToast = useCallback((type, message) => setToast({ type, message }), [])
  const hideToast = useCallback(() => setToast(null), [])

  const loadData = useCallback(async (showSpinner = true) => {
    const showInitialLoader = showSpinner && !hasLoadedData.current
    if (showInitialLoader) setLoading(true)
    setLoadError('')
    try {
      if (!['super_admin', 'employee'].includes(user?.role)) {
        setData(emptyData)
        setDataReady(false)
        throw new Error('لا توجد صلاحية لعرض بيانات الإدارة.')
      }

      if (!hasLoadedData.current) {
        const cachedDashboard = await adminApi.cache.dashboard()
        if (cachedDashboard !== undefined) {
          setData({ dashboard: cachedDashboard ?? null })
          setDataReady(true)
          hasLoadedData.current = true
          setLoading(false)
        }
      }

      const dashboard = await adminApi.dashboard()
      setData({ dashboard: dashboard ?? null })
      setDataReady(true)
      hasLoadedData.current = true
      return true
    } catch (error) {
      setLoadError(error.message || 'تعذر تحميل بيانات لوحة الإدارة.')
      if (!hasLoadedData.current) setDataReady(false)
      throw error
    } finally {
      if (showInitialLoader) setLoading(false)
    }
  }, [user?.role])

  useEffect(() => {
    loadData().catch(() => undefined)
  }, [loadData])

  const refresh = useCallback(() => loadData(false), [loadData])

  const value = {
    user,
    dashboard: data.dashboard,
    loading,
    dataReady,
    loadError,
    refresh,
    toast,
    showToast,
    hideToast,
  }

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>
}

export function useDashboard() {
  const context = useContext(DashboardContext)
  if (!context) throw new Error('useDashboard must be used within DashboardProvider')
  return context
}
