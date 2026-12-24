import { Capacitor } from '@capacitor/core'
import { getAdminCacheScope, readAdminApiCache, writeAdminApiCache } from '../lib/adminLocalCache'
import { cacheAdminDocument, readCachedAdminDocument } from '../lib/adminDocumentCache'

const DEFAULT_API_BASE = 'https://mangerbackend.ahn90073.workers.dev/api/admin'
const API_BASE = (import.meta.env.VITE_ADMIN_API_BASE_URL || DEFAULT_API_BASE).replace(/\/+$/, '')
const TOKEN_KEY = 'mange-admin-session-token'

const localizedErrors = {
  'Internal server error': 'حدث خطأ داخلي في الخادم. حاول مرة أخرى.',
  'Internal server error.': 'حدث خطأ داخلي في الخادم. حاول مرة أخرى.',
}

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function getSessionToken() {
  try {
    if (Capacitor.getPlatform() === 'android') {
      let persistentToken = ''
      try {
        persistentToken = window.localStorage.getItem(TOKEN_KEY) || ''
      } catch {
        return window.sessionStorage.getItem(TOKEN_KEY) || ''
      }
      if (persistentToken) return persistentToken

      // Migrate an existing token from the old tab-scoped store on first launch.
      const legacyToken = window.sessionStorage.getItem(TOKEN_KEY) || ''
      if (legacyToken) {
        window.localStorage.setItem(TOKEN_KEY, legacyToken)
        window.sessionStorage.removeItem(TOKEN_KEY)
      }
      return legacyToken
    }
    return window.sessionStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setSessionToken(token) {
  if (Capacitor.getPlatform() === 'android') {
    try {
      if (token) window.localStorage.setItem(TOKEN_KEY, token)
      else window.localStorage.removeItem(TOKEN_KEY)
      window.sessionStorage.removeItem(TOKEN_KEY)
    } catch {
      // Fall back to the current WebView session if persistent storage is blocked.
      try {
        if (token) window.sessionStorage.setItem(TOKEN_KEY, token)
        else window.sessionStorage.removeItem(TOKEN_KEY)
      } catch {
        // In-memory UI state still works until WebView reloads.
      }
    }
    return
  }

  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token)
    else window.sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // Private browsing modes may reject storage; the current in-memory login still works until reload.
  }
}

function apiMessage(payload, status) {
  const message = payload?.message || payload?.error || ''
  if (localizedErrors[message]) return localizedErrors[message]
  if (status === 401) return message || 'انتهت جلسة الدخول. سجّل الدخول مجددًا.'
  if (status === 403) return message || 'ليس لديك صلاحية لتنفيذ هذه العملية.'
  if (status === 404) return 'العنصر المطلوب غير موجود.'
  if (status >= 500) return message || 'تعذر إكمال الطلب بسبب مشكلة في الخادم.'
  return message || 'تعذر إكمال الطلب.'
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const cacheable = method === 'GET' && auth
  const cached = cacheable ? await readAdminApiCache(path) : undefined
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 25000)
  const headers = { Accept: 'application/json' }
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && !isFormData) headers['Content-Type'] = 'application/json'
  const token = auth ? getSessionToken() : ''
  if (token) headers.Authorization = `Bearer ${token}`

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok || payload?.success === false) {
      if (response.status === 401 && token) {
        setSessionToken('')
        window.dispatchEvent(new Event('mange:auth-expired'))
      }
      if (cacheable && cached !== undefined && response.status >= 500) return cached
      throw new ApiError(apiMessage(payload, response.status), response.status)
    }
    const data = payload?.data ?? payload
    if (cacheable) await writeAdminApiCache(path, data)
    return data
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (cacheable && cached !== undefined) return cached
    if (error?.name === 'AbortError') throw new ApiError('انتهت مهلة الاتصال بخادم الإدارة. حاول مرة أخرى.')
    throw new ApiError('تعذر الاتصال بخادم الإدارة. تحقق من الإنترنت وإعدادات CORS.')
  } finally {
    window.clearTimeout(timeout)
  }
}

async function uploadPromotionMedia(file, signaturePath = '/promotions/upload-signature') {
  const signature = await request(signaturePath, {
    method: 'POST',
    body: { contentType: file.type },
  })
  const { cloudName, apiKey, timestamp, signature: uploadSignature, assetFolder, publicId, resourceType } = signature || {}
  if (!cloudName || !apiKey || !timestamp || !uploadSignature || !assetFolder || !publicId || !['image', 'video'].includes(resourceType)) {
    throw new ApiError('استجابة توقيع رفع الوسائط غير مكتملة.')
  }

  const formData = new FormData()
  formData.append('file', file)
  formData.append('api_key', apiKey)
  formData.append('timestamp', String(timestamp))
  formData.append('signature', uploadSignature)
  formData.append('asset_folder', assetFolder)
  formData.append('public_id', publicId)

  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 120000)
  try {
    // Do not set Content-Type here: the browser must add the multipart boundary.
    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    })
    const result = await response.json().catch(() => null)
    if (!response.ok) {
      throw new ApiError(result?.error?.message || 'تعذر رفع الوسيط إلى Cloudinary.', response.status)
    }
    const secureUrl = result?.secure_url
    const returnedPublicId = result?.public_id
    let parsedUrl
    try {
      parsedUrl = new URL(secureUrl)
    } catch {
      parsedUrl = null
    }
    if (!secureUrl || !returnedPublicId || parsedUrl?.protocol !== 'https:' || parsedUrl.hostname !== 'res.cloudinary.com') {
      throw new ApiError('استجابة Cloudinary لا تحتوي على رابط وسيط آمن صالح.')
    }
    return {
      mediaUrl: secureUrl,
      mediaKey: returnedPublicId,
      mediaType: resourceType === 'video' ? 'video' : 'image',
    }
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error?.name === 'AbortError') throw new ApiError('انتهت مهلة رفع الوسيط. حاول باستخدام ملف أصغر أو أعد المحاولة.')
    throw new ApiError('تعذر رفع الوسيط إلى Cloudinary. تحقق من الاتصال ثم أعد المحاولة.')
  } finally {
    window.clearTimeout(timeout)
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new ApiError('تعذر قراءة ملف الصورة.'))
    reader.readAsDataURL(file)
  })
}

// Temporary path while the store's Cloudinary keys are missing: the Worker
// stores the image in KV and hands back a public URL.
async function uploadCatalogImageToWorker(file) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type || '')) {
    throw new ApiError('اختر صورة بصيغة JPG أو PNG أو WebP.')
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new ApiError('حجم الصورة يجب أن يكون أقل من 5 ميجابايت.')
  }
  const dataUrl = await readFileAsDataUrl(file)
  const result = await request('/catalog/upload-image', { method: 'POST', body: { dataUrl, name: file.name } })
  if (!result?.url) throw new ApiError('استجابة رفع الصورة غير مكتملة.')
  return { mediaUrl: result.url, mediaKey: result.publicId || result.url, mediaType: 'image' }
}

async function uploadCatalogImage(file) {
  try {
    return await uploadPromotionMedia(file, '/catalog/upload-signature')
  } catch (error) {
    // 503 means the Worker has no Cloudinary keys yet: fall back to KV storage.
    if (!(error instanceof ApiError) || error.status !== 503) throw error
    return uploadCatalogImageToWorker(file)
  }
}

function pageQuery(page, limit = 100, extra = {}) {
  const query = new URLSearchParams({ page: String(page), limit: String(limit), ...extra })
  return `?${query.toString()}`
}

async function uploadNotificationImage(file) {
  const signature = await request('/notifications/upload-signature', {
    method: 'POST',
    body: { contentType: file.type },
  })
  const { cloudName, apiKey, timestamp, signature: uploadSignature, assetFolder, publicId, resourceType } = signature || {}
  if (!cloudName || !apiKey || !timestamp || !uploadSignature || !assetFolder || !publicId || resourceType !== 'image') {
    throw new ApiError('استجابة توقيع رفع صورة الإشعار غير مكتملة.')
  }

  const formData = new FormData()
  formData.append('file', file)
  formData.append('api_key', apiKey)
  formData.append('timestamp', String(timestamp))
  formData.append('signature', uploadSignature)
  formData.append('asset_folder', assetFolder)
  formData.append('public_id', publicId)

  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 120000)
  try {
    // Do not set Content-Type here: the browser must add the multipart boundary.
    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    })
    const result = await response.json().catch(() => null)
    if (!response.ok) {
      throw new ApiError(result?.error?.message || 'تعذر رفع صورة الإشعار إلى Cloudinary.', response.status)
    }
    const secureUrl = result?.secure_url
    let parsedUrl
    try {
      parsedUrl = new URL(secureUrl)
    } catch {
      parsedUrl = null
    }
    if (!secureUrl || parsedUrl?.protocol !== 'https:' || parsedUrl.hostname !== 'res.cloudinary.com') {
      throw new ApiError('استجابة Cloudinary لا تحتوي على رابط صورة آمن صالح.')
    }
    return secureUrl
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error?.name === 'AbortError') throw new ApiError('انتهت مهلة رفع صورة الإشعار. حاول باستخدام ملف أصغر أو أعد المحاولة.')
    throw new ApiError('تعذر رفع صورة الإشعار إلى Cloudinary. تحقق من الاتصال ثم أعد المحاولة.')
  } finally {
    window.clearTimeout(timeout)
  }
}

const apiPaths = {
  me: () => '/auth/me',
  dashboard: () => '/dashboard',
  employees: () => '/employees',
  notificationStatus: () => '/notifications/status',
  notificationContacts: (audience = '', page = 1, limit = 50) => `/notifications/contacts${pageQuery(page, limit, audience ? { audience } : {})}`,
  shipmentActivationRequests: (status = 'all', limit = 50) => `/notifications/shipment-requests${pageQuery(1, limit, { status })}`,
  promotions: () => '/promotions',
  catalogProducts: (page = 1, limit = 50, search = '') => `/catalog/products${pageQuery(page, limit, search ? { search } : {})}`,
  catalogCategories: () => '/catalog/categories',
}

const cached = (path) => readAdminApiCache(path)

export const adminApi = {
  cache: {
    me: () => cached(apiPaths.me()),
    dashboard: () => cached(apiPaths.dashboard()),
    employees: () => cached(apiPaths.employees()),
    notificationStatus: () => cached(apiPaths.notificationStatus()),
    notificationContacts: (audience = '', page = 1, limit = 50) => cached(apiPaths.notificationContacts(audience, page, limit)),
    shipmentActivationRequests: (status = 'all', limit = 50) => cached(apiPaths.shipmentActivationRequests(status, limit)),
    promotions: () => cached(apiPaths.promotions()),
  },
  login: (credentials) => request('/auth/login', { method: 'POST', body: credentials, auth: false }),
  googleLogin: (idToken) => request('/auth/google', { method: 'POST', body: { idToken }, auth: false }),
  me: () => request('/auth/me'),
  logout: () => request('/auth/logout', { method: 'POST' }),
  dashboard: () => request('/dashboard'),
  notificationStatus: () => request('/notifications/status'),
  notificationContacts: (audience = '', page = 1, limit = 50) => request(`/notifications/contacts${pageQuery(page, limit, audience ? { audience } : {})}`),
  shipmentActivationRequests: (status = 'all', limit = 50) => request(`/notifications/shipment-requests${pageQuery(1, limit, { status })}`),
  sendNotification: (campaign) => request('/notifications/send', { method: 'POST', body: campaign }),
  uploadNotificationImage,
  promotions: () => request(apiPaths.promotions()),
  uploadPromotionMedia,
  uploadCatalogImage,
  deletePromotionMedia: (publicId, mediaType) => request('/promotions/delete-media', {
    method: 'POST',
    body: { publicId, mediaType },
  }),
  createPromotion: (promotion) => request(apiPaths.promotions(), { method: 'POST', body: promotion }),
  updatePromotion: (id, promotion) => request(`/promotions/${encodeURIComponent(id)}`, { method: 'PATCH', body: promotion }),
  deletePromotion: (id) => request(`/promotions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  employees: () => request('/employees'),
  createEmployee: (employee) => request('/employees', { method: 'POST', body: employee }),
  updateEmployeeStatus: (id, isActive) => request(`/employees/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { isActive } }),
  updateEmployeeGovernorates: (id, governorates) => request(`/employees/${encodeURIComponent(id)}/governorates`, { method: 'PATCH', body: { governorates } }),
  catalogProducts: (page = 1, limit = 50, search = '') => request(apiPaths.catalogProducts(page, limit, search)),
  createCatalogProduct: (product) => request('/catalog/products', { method: 'POST', body: product }),
  updateCatalogProduct: (id, product) => request(`/catalog/products/${encodeURIComponent(id)}`, { method: 'PATCH', body: product }),
  deleteCatalogProduct: (id) => request(`/catalog/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  catalogCategories: () => request(apiPaths.catalogCategories()),
  createCatalogCategory: (category) => request('/catalog/categories', { method: 'POST', body: category }),
  updateCatalogCategory: (id, category) => request(`/catalog/categories/${encodeURIComponent(id)}`, { method: 'PATCH', body: category }),
  deleteCatalogCategory: (id) => request(`/catalog/categories/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
