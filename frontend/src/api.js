const TOKEN_KEY = 'file-transfer-token'

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token) {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearStoredToken() {
  localStorage.removeItem(TOKEN_KEY)
}

export async function login(password) {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password })
  })
  return parseResponse(response)
}

export async function listFiles(token) {
  const response = await fetch('/api/files', {
    headers: authHeaders(token)
  })
  return parseResponse(response)
}

export function uploadFile(endpoint, file, token, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const form = new FormData()
    form.append('file', file)

    xhr.open('POST', endpoint)
    xhr.setRequestHeader('Authorization', `Bearer ${token}`)

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    }

    xhr.onload = () => {
      let payload = {}
      try {
        payload = JSON.parse(xhr.responseText || '{}')
      } catch {
        payload = { error: '服务器返回内容无法解析' }
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(payload)
      } else {
        reject(new Error(payload.error || '上传失败'))
      }
    }

    xhr.onerror = () => reject(new Error('网络连接失败'))
    xhr.send(form)
  })
}

export async function downloadFile(file, token) {
  const response = await fetch(`/api/files/${file.id}/download`, {
    headers: authHeaders(token)
  })

  if (!response.ok) {
    const payload = await safeJson(response)
    throw new Error(payload.error || '下载失败')
  }

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.original_name
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export async function fetchFileText(id, token) {
  const response = await fetch(`/api/files/${id}/download`, {
    headers: authHeaders(token)
  })

  if (!response.ok) {
    const payload = await safeJson(response)
    throw new Error(payload.error || '读取文本失败')
  }

  return response.text()
}

export async function deleteFile(id, token) {
  const response = await fetch(`/api/files/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token)
  })
  return parseResponse(response)
}

export function previewUrl(id, token) {
  return `/api/files/${id}/download?preview=1&token=${encodeURIComponent(token)}`
}

function authHeaders(token) {
  return { Authorization: `Bearer ${token}` }
}

async function parseResponse(response) {
  const payload = await safeJson(response)
  if (!response.ok) {
    throw new Error(payload.error || '请求失败')
  }
  return payload
}

async function safeJson(response) {
  try {
    return await response.json()
  } catch {
    return {}
  }
}
