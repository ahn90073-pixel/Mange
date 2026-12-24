import { useCallback, useEffect, useState } from 'react'
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import Modal from '../components/ui/Modal'
import { adminApi } from '../api/client'
import { useDashboard } from '../context/DashboardContext'

const emptyForm = {
  id: null,
  name: '',
  price: '',
  compareAtPrice: '',
  stockQuantity: '0',
  categoryId: '',
  description: '',
  imageUrl: '',
  isPublished: false,
}

function toForm(product) {
  return {
    id: product.id,
    name: product.name || '',
    price: product.price === null || product.price === undefined ? '' : String(product.price),
    compareAtPrice: product.compareAtPrice === null || product.compareAtPrice === undefined ? '' : String(product.compareAtPrice),
    stockQuantity: String(product.stockQuantity ?? 0),
    categoryId: product.categoryId || '',
    description: product.description || '',
    imageUrl: product.imageUrl || '',
    isPublished: Boolean(product.isPublished),
  }
}

export default function CatalogPage() {
  const { showToast } = useDashboard()
  const [tab, setTab] = useState('products')
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [categoryName, setCategoryName] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [productPage, categoryData] = await Promise.all([
        adminApi.catalogProducts(1, 100, search),
        adminApi.catalogCategories(),
      ])
      setProducts(productPage?.items || [])
      setCategories(categoryData?.items || [])
    } catch (error) {
      showToast('error', error.message)
    } finally {
      setLoading(false)
    }
  }, [search, showToast])

  useEffect(() => {
    load()
  }, [load])

  const categoryName_ = (id) => categories.find((category) => category.id === id)?.name || 'عام'

  const submit = async (event) => {
    event.preventDefault()
    if (!form) return
    const payload = {
      name: form.name.trim(),
      price: Number(form.price),
      compareAtPrice: form.compareAtPrice === '' ? null : Number(form.compareAtPrice),
      stockQuantity: Number(form.stockQuantity || 0),
      categoryId: form.categoryId || null,
      description: form.description.trim() || null,
      imageUrl: form.imageUrl.trim() || null,
      images: form.imageUrl.trim() ? [form.imageUrl.trim()] : [],
      isPublished: form.isPublished,
    }
    setSaving(true)
    try {
      if (form.id) await adminApi.updateCatalogProduct(form.id, payload)
      else await adminApi.createCatalogProduct(payload)
      showToast('success', form.id ? 'تم تحديث المنتج' : 'تم إنشاء المنتج')
      setForm(null)
      await load()
    } catch (error) {
      showToast('error', error.message)
    } finally {
      setSaving(false)
    }
  }

  const togglePublished = async (product) => {
    try {
      await adminApi.updateCatalogProduct(product.id, { isPublished: !product.isPublished })
      await load()
    } catch (error) {
      showToast('error', error.message)
    }
  }

  const removeProduct = async (product) => {
    if (!window.confirm(`حذف «${product.name}»؟`)) return
    try {
      await adminApi.deleteCatalogProduct(product.id)
      showToast('success', 'تم حذف المنتج')
      await load()
    } catch (error) {
      showToast('error', error.message)
    }
  }

  const uploadImage = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const result = await adminApi.uploadPromotionMedia(file)
      setForm((current) => (current ? { ...current, imageUrl: result.mediaUrl } : current))
      showToast('success', 'تم رفع الصورة')
    } catch (error) {
      showToast('error', error.message)
    } finally {
      setUploading(false)
      event.target.value = ''
    }
  }

  const addCategory = async (event) => {
    event.preventDefault()
    if (!categoryName.trim()) return
    try {
      await adminApi.createCatalogCategory({ name: categoryName.trim() })
      setCategoryName('')
      await load()
    } catch (error) {
      showToast('error', error.message)
    }
  }

  const removeCategory = async (category) => {
    if (!window.confirm(`حذف تصنيف «${category.name}»؟ المنتجات هتبقى «عام».`)) return
    try {
      await adminApi.deleteCatalogCategory(category.id)
      await load()
    } catch (error) {
      showToast('error', error.message)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button type="button" onClick={() => setTab('products')} className={tab === 'products' ? 'btn-primary' : 'btn-secondary'}>المنتجات</button>
          <button type="button" onClick={() => setTab('categories')} className={tab === 'categories' ? 'btn-primary' : 'btn-secondary'}>التصنيفات</button>
        </div>
        <div className="flex items-center gap-2">
          {tab === 'products' && (
            <input className="input" placeholder="بحث بالاسم" value={search} onChange={(event) => setSearch(event.target.value)} />
          )}
          <button type="button" onClick={load} className="btn-secondary"><RefreshCw size={16} /> تحديث</button>
          {tab === 'products' && (
            <button type="button" onClick={() => setForm({ ...emptyForm })} className="btn-primary"><Plus size={16} /> منتج جديد</button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="card flex items-center justify-center gap-2 p-10 text-neutral-500"><LoaderCircle className="animate-spin" size={18} /> جاري التحميل…</div>
      ) : tab === 'products' ? (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-right text-xs text-neutral-500">
                <th className="p-3">المنتج</th><th className="p-3">السعر</th><th className="p-3">المخزون</th>
                <th className="p-3">التصنيف</th><th className="p-3">الحالة</th><th className="p-3">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id} className="table-row-hover border-t border-neutral-100">
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      {product.imageUrl ? <img src={product.imageUrl} alt="" className="h-9 w-9 rounded-lg object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-neutral-100 text-neutral-400"><ImageIcon size={16} /></span>}
                      <span className="font-semibold text-neutral-800">{product.name}</span>
                    </div>
                  </td>
                  <td className="p-3">{Number(product.price).toLocaleString('ar-EG')} ج.م</td>
                  <td className="p-3">{product.stockQuantity}</td>
                  <td className="p-3">{categoryName_(product.categoryId)}</td>
                  <td className="p-3">
                    {product.isPublished
                      ? <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">منشور</span>
                      : <span className="rounded-full bg-neutral-100 px-2 py-1 text-xs font-bold text-neutral-600">مخفي</span>}
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-1">
                      <button type="button" title={product.isPublished ? 'إخفاء' : 'نشر'} onClick={() => togglePublished(product)} className="rounded-lg p-2 hover:bg-neutral-100">
                        {product.isPublished ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                      <button type="button" title="تعديل" onClick={() => setForm(toForm(product))} className="rounded-lg p-2 hover:bg-neutral-100"><Edit3 size={16} /></button>
                      <button type="button" title="حذف" onClick={() => removeProduct(product)} className="rounded-lg p-2 text-danger-600 hover:bg-danger-50"><Trash2 size={16} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {!products.length && <tr><td colSpan={6} className="p-6 text-center text-neutral-500">مفيش منتجات بعد.</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={addCategory} className="card flex flex-wrap items-end gap-3 p-4">
            <label className="flex-1 space-y-1.5"><span className="text-xs font-semibold text-neutral-600">تصنيف جديد</span>
              <input className="input" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="اسم التصنيف" />
            </label>
            <button type="submit" className="btn-primary"><Plus size={16} /> إضافة</button>
          </form>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-right text-xs text-neutral-500"><th className="p-3">التصنيف</th><th className="p-3">عدد المنتجات</th><th className="p-3">إجراءات</th></tr></thead>
              <tbody>
                {categories.map((category) => (
                  <tr key={category.id} className="table-row-hover border-t border-neutral-100">
                    <td className="p-3 font-semibold text-neutral-800">{category.name}</td>
                    <td className="p-3">{category.productCount}</td>
                    <td className="p-3"><button type="button" onClick={() => removeCategory(category)} className="rounded-lg p-2 text-danger-600 hover:bg-danger-50"><Trash2 size={16} /></button></td>
                  </tr>
                ))}
                {!categories.length && <tr><td colSpan={3} className="p-6 text-center text-neutral-500">مفيش تصنيفات بعد.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? 'تعديل منتج' : 'منتج جديد'} maxWidth="max-w-2xl">
          <form onSubmit={submit} className="space-y-4">
            <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-600">الاسم</span>
              <input required className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-600">السعر</span>
                <input required type="number" min="0" step="0.01" className="input" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} />
              </label>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-600">سعر قبل الخصم</span>
                <input type="number" min="0" step="0.01" className="input" value={form.compareAtPrice} onChange={(event) => setForm({ ...form, compareAtPrice: event.target.value })} />
              </label>
              <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-600">المخزون</span>
                <input type="number" min="0" step="1" className="input" value={form.stockQuantity} onChange={(event) => setForm({ ...form, stockQuantity: event.target.value })} />
              </label>
            </div>
            <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-600">التصنيف</span>
              <select className="input" value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
                <option value="">عام</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            <label className="block space-y-1.5"><span className="text-xs font-semibold text-neutral-600">الوصف</span>
              <textarea rows={3} className="input resize-y" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </label>
            <div className="space-y-2">
              <span className="text-xs font-semibold text-neutral-600">الصورة</span>
              <div className="flex flex-wrap items-center gap-2">
                <input className="input flex-1" dir="ltr" placeholder="https://…" value={form.imageUrl} onChange={(event) => setForm({ ...form, imageUrl: event.target.value })} />
                <label className="btn-secondary cursor-pointer">
                  {uploading ? <LoaderCircle size={16} className="animate-spin" /> : <Upload size={16} />} رفع صورة
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={uploadImage} />
                </label>
              </div>
              {form.imageUrl && <img src={form.imageUrl} alt="" className="h-24 w-24 rounded-xl object-cover" />}
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-neutral-700">
              <input type="checkbox" checked={form.isPublished} onChange={(event) => setForm({ ...form, isPublished: event.target.checked })} />
              نشر المنتج للجمهور
            </label>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="btn-secondary"><X size={16} /> إلغاء</button>
              <button type="submit" disabled={saving} className="btn-primary">{saving ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />} حفظ</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
