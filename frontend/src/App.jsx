import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  File as FileIcon,
  FileText,
  FolderOpen,
  Image,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  Trash2
} from 'lucide-react'
import {
  clearStoredToken,
  deleteFile,
  downloadFile,
  fetchFileText,
  getStoredToken,
  listFiles,
  login,
  previewUrl,
  setStoredToken,
  uploadFile
} from './api'

const OWNED_IDS_KEY = 'file-transfer-owned-file-ids'
const TEXT_PREVIEW_LIMIT = 256 * 1024

function App() {
  const [token, setToken] = useState(getStoredToken())
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isBooting, setIsBooting] = useState(true)
  const [files, setFiles] = useState([])
  const [notice, setNotice] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [loadingList, setLoadingList] = useState(false)
  const [textPreviews, setTextPreviews] = useState({})
  const [ownedIds, setOwnedIds] = useState(() => readOwnedIds())
  const streamRef = useRef(null)

  useEffect(() => {
    if (!token) {
      setIsBooting(false)
      return
    }

    refreshFiles(token, { silent: true })
      .then(() => setIsAuthenticated(true))
      .catch(() => {
        clearStoredToken()
        setToken(null)
        setIsAuthenticated(false)
      })
      .finally(() => setIsBooting(false))
  }, [])

  useEffect(() => {
    if (!isAuthenticated) return
    const stream = streamRef.current
    if (!stream) return

    window.requestAnimationFrame(() => {
      stream.scrollTo({ top: stream.scrollHeight, behavior: 'smooth' })
    })
  }, [files.length, isAuthenticated])

  const totals = useMemo(() => {
    return files.reduce(
      (acc, item) => {
        acc.count += 1
        acc.size += item.size
        if (item.category === 'image') acc.images += 1
        if (isTextFile(item)) acc.texts += 1
        return acc
      },
      { count: 0, images: 0, texts: 0, size: 0 }
    )
  }, [files])

  async function handleLogin(password) {
    const payload = await login(password)
    setStoredToken(payload.token)
    setToken(payload.token)
    await refreshFiles(payload.token, { silent: true })
    setIsAuthenticated(true)
    setNotice({ type: 'success', message: '登录成功' })
  }

  async function refreshFiles(activeToken = token, options = {}) {
    if (!activeToken) return []
    if (!options.silent) setLoadingList(true)

    try {
      const payload = await listFiles(activeToken)
      const items = payload.files || []
      setFiles(items)
      hydrateTextPreviews(items, activeToken)
      return items
    } finally {
      if (!options.silent) setLoadingList(false)
    }
  }

  async function hydrateTextPreviews(items, activeToken) {
    const candidates = items.filter((item) => {
      return canPreviewText(item) && textPreviews[item.id] === undefined
    })
    if (candidates.length === 0) return

    const results = await Promise.all(
      candidates.map(async (item) => {
        try {
          return [item.id, await fetchFileText(item.id, activeToken)]
        } catch {
          return [item.id, null]
        }
      })
    )

    setTextPreviews((current) => {
      const next = { ...current }
      for (const [id, text] of results) {
        if (text !== null) next[id] = text
      }
      return next
    })
  }

  function logout() {
    clearStoredToken()
    setToken(null)
    setFiles([])
    setTextPreviews({})
    setIsAuthenticated(false)
  }

  function rememberUploaded(file, text = null) {
    setFiles((current) => [...current.filter((item) => item.id !== file.id), file])
    rememberOwnedId(file.id)
    if (text !== null) {
      setTextPreviews((current) => ({ ...current, [file.id]: text }))
    }
  }

  function rememberOwnedId(id) {
    setOwnedIds((current) => {
      const next = new Set(current)
      next.add(String(id))
      saveOwnedIds(next)
      return next
    })
  }

  function forgetOwnedId(id) {
    setOwnedIds((current) => {
      const next = new Set(current)
      next.delete(String(id))
      saveOwnedIds(next)
      return next
    })
  }

  async function handleTextSend(content, onProgress) {
    const file = new File([content], defaultTextFileName(), {
      type: 'text/plain;charset=utf-8'
    })
    const payload = await uploadFile('/api/files/upload', file, token, onProgress)
    rememberUploaded(payload.file, content)
    setNotice({ type: 'success', message: '文本已发送' })
  }

  async function handleFilesSend(selectedFiles, onProgress, onUploadLabel) {
    let uploadedCount = 0

    for (const file of selectedFiles) {
      onUploadLabel(file.name)
      onProgress(0)
      const endpoint = file.type.startsWith('image/') ? '/api/images/upload' : '/api/files/upload'
      const payload = await uploadFile(endpoint, file, token, onProgress)
      rememberUploaded(payload.file)
      uploadedCount += 1
    }

    setNotice({
      type: 'success',
      message: uploadedCount > 1 ? `已上传 ${uploadedCount} 个文件` : '文件已上传'
    })
  }

  async function handleDelete() {
    if (!deleteTarget) return

    await deleteFile(deleteTarget.id, token)
    setFiles((current) => current.filter((item) => item.id !== deleteTarget.id))
    setTextPreviews((current) => {
      const next = { ...current }
      delete next[deleteTarget.id]
      return next
    })
    forgetOwnedId(deleteTarget.id)
    setDeleteTarget(null)
    setNotice({ type: 'success', message: '删除成功' })
  }

  if (isBooting) {
    return <BootScreen />
  }

  if (!isAuthenticated) {
    return <LoginPage onLogin={handleLogin} />
  }

  return (
    <main className="h-screen overflow-hidden bg-[#dbe5f1] text-base-content">
      <div className="mx-auto flex h-full max-w-[950px] flex-col border-x border-base-300/70 bg-[#f7f7f7] shadow-sm">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-base-300 bg-base-100 px-4">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold">文件传输助手</h1>
            <p className="truncate text-xs text-base-content/50">
              {totals.count} 个文件 · {totals.texts} 条文本 · {totals.images} 张图片 · {formatSize(totals.size)}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button className="btn btn-square btn-ghost btn-sm" title="刷新" onClick={() => refreshFiles()}>
              {loadingList ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </button>
            <button className="btn btn-square btn-ghost btn-sm" title="退出" onClick={logout}>
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <section ref={streamRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
          <MessageStream
            files={files}
            ownedIds={ownedIds}
            textPreviews={textPreviews}
            token={token}
            onDownload={async (file) => {
              try {
                await downloadFile(file, token)
              } catch (error) {
                setNotice({ type: 'error', message: error.message })
              }
            }}
            onDelete={setDeleteTarget}
          />
        </section>

        <Composer
          onSendText={handleTextSend}
          onSendFiles={handleFilesSend}
          onError={(message) => setNotice({ type: 'error', message })}
        />
      </div>

      {notice && <Toast notice={notice} onClose={() => setNotice(null)} />}
      <DeleteDialog
        file={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          try {
            await handleDelete()
          } catch (error) {
            setNotice({ type: 'error', message: error.message })
          }
        }}
      />
    </main>
  )
}

function BootScreen() {
  return (
    <div className="grid min-h-screen place-items-center bg-base-200">
      <span className="loading loading-spinner loading-lg" />
    </div>
  )
}

function LoginPage({ onLogin }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await onLogin(password)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#dbe5f1] px-4">
      <form className="w-full max-w-sm rounded-lg border border-base-300 bg-base-100 p-6 shadow-sm" onSubmit={submit}>
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-lg bg-primary text-primary-content">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">文件传输助手</h1>
            <p className="text-sm text-base-content/60">请输入本地访问密码</p>
          </div>
        </div>

        <label className="form-control">
          <div className="label">
            <span className="label-text">访问密码</span>
          </div>
          <input
            className="input input-bordered"
            type="password"
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        {error && <div className="alert alert-error mt-4 py-2 text-sm">{error}</div>}

        <button className="btn btn-primary mt-6 w-full" disabled={loading || !password}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
          登录
        </button>
      </form>
    </main>
  )
}

function MessageStream({ files, ownedIds, textPreviews, token, onDownload, onDelete }) {
  const orderedFiles = useMemo(() => {
    return [...files].sort((a, b) => {
      const byTime = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      return byTime || a.id - b.id
    })
  }, [files])

  if (orderedFiles.length === 0) {
    return (
      <div className="grid min-h-full place-items-center text-center">
        <div className="text-base-content/45">
          <FileText className="mx-auto h-10 w-10" />
          <p className="mt-3 text-sm">暂无传输记录</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {orderedFiles.map((file) => (
        <TransferMessage
          key={file.id}
          file={file}
          mine={ownedIds.has(String(file.id))}
          text={textPreviews[file.id]}
          token={token}
          onDownload={onDownload}
          onDelete={onDelete}
        />
      ))}
    </div>
  )
}

function TransferMessage({ file, mine, text, token, onDownload, onDelete }) {
  const textMessage = canPreviewText(file) && text !== undefined
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function handleCopyText() {
    if (!textMessage) return

    try {
      await copyTextToClipboard(text ?? '')
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <article className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`flex max-w-[min(82%,760px)] flex-col ${mine ? 'items-end' : 'items-start'}`}>
        {textMessage ? (
          <TextBubble text={text} mine={mine} />
        ) : (
          <FileBubble file={file} token={token} onDownload={onDownload} onDelete={onDelete} />
        )}

        <div
          className={`mt-1 flex flex-wrap items-center gap-2 text-xs text-base-content/40 ${
            mine ? 'justify-end' : 'justify-start'
          }`}
        >
          <span>{mine ? '我的设备' : '其他设备'}</span>
          <time>{formatMessageDate(file.created_at)}</time>
          {textMessage && (
            <>
              <button
                className={`btn btn-ghost btn-xs h-6 min-h-0 px-1 ${copied ? 'text-success' : ''}`}
                title={copied ? '已复制' : '复制文本'}
                aria-label={copied ? '已复制' : '复制文本'}
                onClick={handleCopyText}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button className="btn btn-ghost btn-xs h-6 min-h-0 px-1" title="下载" onClick={() => onDownload(file)}>
                <Download className="h-3.5 w-3.5" />
              </button>
              <button
                className="btn btn-ghost btn-xs h-6 min-h-0 px-1 text-error"
                title="删除"
                onClick={() => onDelete(file)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  )
}

function TextBubble({ text, mine }) {
  return (
    <div
      className={`rounded-lg px-4 py-3 text-[15px] leading-relaxed shadow-sm ${
        mine ? 'bg-[#95ec69] text-[#111]' : 'border border-base-300 bg-base-100'
      }`}
    >
      <p className="whitespace-pre-wrap break-words" style={{ overflowWrap: 'anywhere' }}>
        {text}
      </p>
    </div>
  )
}

function FileBubble({ file, token, onDownload, onDelete }) {
  const imageFile = file.category === 'image'

  return (
    <div className="w-[min(310px,100%)] rounded-lg border border-base-300 bg-base-100 p-3 shadow-sm">
      <div className="flex min-w-0 items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-base-200">
          {imageFile ? (
            <Image className="h-5 w-5 text-secondary" />
          ) : isTextFile(file) ? (
            <FileText className="h-5 w-5 text-base-content/60" />
          ) : (
            <FileIcon className="h-5 w-5 text-base-content/60" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium" title={file.original_name}>
            {file.original_name}
          </p>
          <p className="mt-0.5 text-sm text-base-content/40">{formatSize(file.size)}</p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button className="btn btn-success btn-sm text-success-content" onClick={() => onDownload(file)}>
          <Download className="h-4 w-4" />
          下载
        </button>
        <button className="btn btn-error btn-sm" onClick={() => onDelete(file)}>
          <Trash2 className="h-4 w-4" />
          删除
        </button>
      </div>

      {imageFile && (
        <img
          className="mt-3 max-h-72 w-full rounded-md border border-base-300 object-contain"
          src={previewUrl(file.id, token)}
          alt={file.original_name}
        />
      )}
    </div>
  )
}

function Composer({ onSendText, onSendFiles, onError }) {
  const [text, setText] = useState('')
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [uploadLabel, setUploadLabel] = useState('')
  const fileInputRef = useRef(null)

  async function sendText() {
    const content = text
    if (!content.trim() || uploading) return

    setUploading(true)
    setProgress(0)
    setUploadLabel('文本消息')
    try {
      await onSendText(content, setProgress)
      setText('')
    } catch (error) {
      onError(error.message)
    } finally {
      setUploading(false)
      setProgress(0)
      setUploadLabel('')
    }
  }

  async function chooseFiles(event) {
    const selectedFiles = Array.from(event.target.files || [])
    event.target.value = ''
    if (selectedFiles.length === 0 || uploading) return

    setUploading(true)
    setProgress(0)
    try {
      await onSendFiles(selectedFiles, setProgress, setUploadLabel)
    } catch (error) {
      onError(error.message)
    } finally {
      setUploading(false)
      setProgress(0)
      setUploadLabel('')
    }
  }

  function handlePrimaryAction() {
    if (text.trim()) {
      sendText()
      return
    }

    fileInputRef.current?.click()
  }

  function handleKeyDown(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    sendText()
  }

  return (
    <footer className="shrink-0 border-t border-base-300 bg-base-100 p-3">
      {uploading && (
        <div className="mb-2 flex items-center gap-3 px-1 text-xs text-base-content/50">
          <span className="max-w-44 truncate">{uploadLabel}</span>
          <progress className="progress progress-success h-1.5 flex-1" value={progress} max="100" />
          <span className="w-9 text-right">{progress}%</span>
        </div>
      )}

      <div className="flex items-end gap-3">
        <input ref={fileInputRef} className="hidden" type="file" multiple onChange={chooseFiles} />

        <button
          className="btn btn-square btn-outline shrink-0"
          type="button"
          title="选择文件"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <FolderOpen className="h-5 w-5" />
        </button>

        <textarea
          className="textarea textarea-bordered min-h-12 flex-1 resize-none leading-6"
          rows="1"
          placeholder="输入消息..."
          value={text}
          disabled={uploading}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
        />

        <button
          className="btn btn-circle btn-success shrink-0 text-success-content"
          type="button"
          title={text.trim() ? '发送文本' : '添加文件'}
          disabled={uploading}
          onClick={handlePrimaryAction}
        >
          {uploading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : text.trim() ? (
            <Send className="h-5 w-5" />
          ) : (
            <Plus className="h-5 w-5" />
          )}
        </button>
      </div>
    </footer>
  )
}

function Toast({ notice, onClose }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 3000)
    return () => window.clearTimeout(timer)
  }, [notice, onClose])

  return (
    <div className="toast toast-end toast-top z-50">
      <div className={`alert ${notice.type === 'error' ? 'alert-error' : 'alert-success'} shadow-lg`}>
        <span>{notice.message}</span>
      </div>
    </div>
  )
}

function DeleteDialog({ file, onClose, onConfirm }) {
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!file) setLoading(false)
  }, [file])

  if (!file) return null

  async function confirm() {
    setLoading(true)
    try {
      await onConfirm()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal modal-open">
      <div className="modal-box rounded-lg">
        <h3 className="text-lg font-semibold">确认删除</h3>
        <p className="mt-3 break-all text-sm text-base-content/70">{file.original_name}</p>
        <div className="modal-action">
          <button className="btn btn-ghost" onClick={onClose} disabled={loading}>
            取消
          </button>
          <button className="btn btn-error" onClick={confirm} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            删除
          </button>
        </div>
      </div>
    </div>
  )
}

function readOwnedIds() {
  try {
    const value = localStorage.getItem(OWNED_IDS_KEY)
    return new Set(JSON.parse(value || '[]').map(String))
  } catch {
    return new Set()
  }
}

function saveOwnedIds(ids) {
  localStorage.setItem(OWNED_IDS_KEY, JSON.stringify([...ids]))
}

function isTextFile(file) {
  return file.category === 'file' && (file.mime_type || '').toLowerCase().startsWith('text/plain')
}

function canPreviewText(file) {
  return isTextFile(file) && file.size <= TEXT_PREVIEW_LIMIT
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(text)
    return
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.readOnly = true
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()

  const copied = document.execCommand('copy')
  textarea.remove()

  if (!copied) {
    throw new Error('复制失败')
  }
}

function formatSize(size) {
  if (!Number.isFinite(size) || size <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1)
  const value = size / Math.pow(1024, index)
  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`
}

function formatMessageDate(value) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date(value))
}

function defaultTextFileName() {
  const now = new Date()
  const date = [
    now.getFullYear(),
    padDatePart(now.getMonth() + 1),
    padDatePart(now.getDate())
  ].join('')
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(padDatePart).join('')
  return `message-${date}-${time}.txt`
}

function padDatePart(value) {
  return String(value).padStart(2, '0')
}

export default App
