import { useEffect, useMemo, useState } from 'react'
import {
  Download,
  File,
  Image,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Trash2,
  Upload
} from 'lucide-react'
import {
  clearStoredToken,
  deleteFile,
  downloadFile,
  getStoredToken,
  listFiles,
  login,
  previewUrl,
  setStoredToken,
  uploadFile
} from './api'

function App() {
  const [token, setToken] = useState(getStoredToken())
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isBooting, setIsBooting] = useState(true)
  const [files, setFiles] = useState([])
  const [notice, setNotice] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [loadingList, setLoadingList] = useState(false)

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

  const totals = useMemo(() => {
    return files.reduce(
      (acc, item) => {
        acc.count += 1
        acc.size += item.size
        if (item.category === 'image') acc.images += 1
        return acc
      },
      { count: 0, images: 0, size: 0 }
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
    if (!activeToken) return
    if (!options.silent) setLoadingList(true)
    try {
      const payload = await listFiles(activeToken)
      setFiles(payload.files || [])
    } finally {
      if (!options.silent) setLoadingList(false)
    }
  }

  function logout() {
    clearStoredToken()
    setToken(null)
    setFiles([])
    setIsAuthenticated(false)
  }

  async function handleDelete() {
    if (!deleteTarget) return
    await deleteFile(deleteTarget.id, token)
    setFiles((current) => current.filter((item) => item.id !== deleteTarget.id))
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
    <main className="min-h-screen bg-base-200">
      <header className="border-b border-base-300 bg-base-100">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-normal text-base-content">文件传输助手</h1>
            <p className="mt-1 text-sm text-base-content/60">
              {totals.count} 个文件，{totals.images} 张图片，共 {formatSize(totals.size)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn btn-ghost btn-sm" onClick={() => refreshFiles()}>
              {loadingList ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              刷新
            </button>
            <button className="btn btn-outline btn-sm" onClick={logout}>
              <LogOut className="h-4 w-4" />
              退出
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[360px_1fr]">
        <section className="space-y-4">
          <Uploader
            title="普通文件"
            description="保存到 files 目录"
            endpoint="/api/files/upload"
            accept=""
            icon={<File className="h-5 w-5" />}
            token={token}
            onUploaded={(file) => {
              setFiles((current) => [file, ...current])
              setNotice({ type: 'success', message: '文件上传成功' })
            }}
            onError={(message) => setNotice({ type: 'error', message })}
          />
          <Uploader
            title="图片"
            description="保存到 images 目录"
            endpoint="/api/images/upload"
            accept="image/*"
            icon={<Image className="h-5 w-5" />}
            token={token}
            onUploaded={(file) => {
              setFiles((current) => [file, ...current])
              setNotice({ type: 'success', message: '图片上传成功' })
            }}
            onError={(message) => setNotice({ type: 'error', message })}
          />
        </section>

        <section className="min-w-0 rounded-box border border-base-300 bg-base-100">
          <div className="flex items-center justify-between border-b border-base-300 px-4 py-3">
            <h2 className="text-base font-semibold">文件列表</h2>
            {loadingList && <span className="loading loading-spinner loading-sm" />}
          </div>
          <FileList
            files={files}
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
    <main className="grid min-h-screen place-items-center bg-base-200 px-4">
      <form className="w-full max-w-sm rounded-box border border-base-300 bg-base-100 p-6 shadow-sm" onSubmit={submit}>
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-box bg-primary text-primary-content">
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

function Uploader({ title, description, endpoint, accept, icon, token, onUploaded, onError }) {
  const [file, setFile] = useState(null)
  const [progress, setProgress] = useState(0)
  const [uploading, setUploading] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (!file) return

    setUploading(true)
    setProgress(0)
    try {
      const payload = await uploadFile(endpoint, file, token, setProgress)
      onUploaded(payload.file)
      setFile(null)
      event.currentTarget.reset()
    } catch (error) {
      onError(error.message)
    } finally {
      setUploading(false)
    }
  }

  return (
    <form className="rounded-box border border-base-300 bg-base-100 p-4" onSubmit={submit}>
      <div className="mb-4 flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-box bg-secondary text-secondary-content">{icon}</div>
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-sm text-base-content/60">{description}</p>
        </div>
      </div>

      <input
        className="file-input file-input-bordered w-full"
        type="file"
        accept={accept}
        onChange={(event) => setFile(event.target.files?.[0] || null)}
      />

      {file && (
        <p className="mt-3 truncate text-sm text-base-content/70" title={file.name}>
          {file.name} · {formatSize(file.size)}
        </p>
      )}

      {uploading && (
        <progress className="progress progress-primary mt-4 w-full" value={progress} max="100">
          {progress}%
        </progress>
      )}

      <button className="btn btn-primary mt-4 w-full" disabled={!file || uploading}>
        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        上传
      </button>
    </form>
  )
}

function FileList({ files, token, onDownload, onDelete }) {
  if (files.length === 0) {
    return (
      <div className="grid min-h-80 place-items-center px-4 py-12 text-center">
        <div>
          <File className="mx-auto h-10 w-10 text-base-content/30" />
          <p className="mt-3 text-sm text-base-content/60">暂无文件</p>
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>文件</th>
            <th>类型</th>
            <th>大小</th>
            <th>上传时间</th>
            <th className="text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          {files.map((file) => (
            <tr key={file.id}>
              <td className="min-w-72">
                <div className="flex items-center gap-3">
                  {file.category === 'image' ? (
                    <img
                      className="h-12 w-12 rounded object-cover"
                      src={previewUrl(file.id, token)}
                      alt={file.original_name}
                    />
                  ) : (
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded bg-base-200">
                      <File className="h-5 w-5 text-base-content/60" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="max-w-72 truncate font-medium" title={file.original_name}>
                      {file.original_name}
                    </p>
                    <p className="max-w-72 truncate text-xs text-base-content/50" title={file.mime_type}>
                      {file.mime_type}
                    </p>
                  </div>
                </div>
              </td>
              <td>
                <span className={`badge ${file.category === 'image' ? 'badge-secondary' : 'badge-outline'}`}>
                  {file.category === 'image' ? '图片' : '文件'}
                </span>
              </td>
              <td>{formatSize(file.size)}</td>
              <td>{formatDate(file.created_at)}</td>
              <td>
                <div className="flex justify-end gap-2">
                  <button className="btn btn-ghost btn-sm" title="下载" onClick={() => onDownload(file)}>
                    <Download className="h-4 w-4" />
                  </button>
                  <button className="btn btn-ghost btn-sm text-error" title="删除" onClick={() => onDelete(file)}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
      <div className="modal-box">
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

function formatSize(size) {
  if (!Number.isFinite(size) || size <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1)
  const value = size / Math.pow(1024, index)
  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`
}

function formatDate(value) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value))
}

export default App
