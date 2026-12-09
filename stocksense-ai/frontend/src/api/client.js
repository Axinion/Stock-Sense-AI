import axios from 'axios'
import { modeHeaders } from './mode'

const api = axios.create({ timeout: 20000 })
api.isAxiosError = axios.isAxiosError
api.interceptors.request.use((config) => {
  Object.assign(config.headers, modeHeaders())
  return config
})
api.interceptors.response.use((response) => response, (error) => {
  if (error.response?.data?.message) error.message = error.response.data.message
  return Promise.reject(error)
})
export default api

export async function apiJson(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...modeHeaders(), ...options.headers } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.message || data.error || `Request failed (${response.status})`)
    error.status = response.status
    throw error
  }
  return data
}
