import { useEffect, useState } from 'react'
import { Megaphone, Users, RefreshCw } from 'lucide-react'
import StatCard from '../components/ui/StatCard'
import { useDashboard } from '../context/DashboardContext'
import { formatNumber } from '../utils/format'

export default function DashboardPage() {
  const { dashboard, refresh, user } = useDashboard()
  const [refreshing, setRefreshing] = useState(false)
  const promotions = dashboard?.promotions || { total: 0, active: 0 }
  const activeAdmins = dashboard?.activeAdmins || 0

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await refresh()
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    document.title = 'لوحة التحكم'
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-neutral-900">مرحبًا {user?.fullName || 'بك'}</h2>
          <p className="text-sm text-neutral-500">نظرة سريعة على ما تديره المنصة الآن.</p>
        </div>
        <button type="button" onClick={handleRefresh} disabled={refreshing} className="btn-secondary">
          <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} /> تحديث
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard title="البنرات الترويجية" value={formatNumber(promotions.total || 0)} icon={Megaphone} color="primary" />
        <StatCard title="بنرات فعّالة الآن" value={formatNumber(promotions.active || 0)} icon={Megaphone} color="success" />
        <StatCard title="حسابات الإدارة النشطة" value={formatNumber(activeAdmins)} icon={Users} color="warning" />
      </div>
    </div>
  )
}
