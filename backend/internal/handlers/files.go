package handlers

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"file-transfer/backend/internal/config"
	"file-transfer/backend/internal/models"
	"file-transfer/backend/internal/storage"

	"github.com/gin-gonic/gin"
)

type FileHandler struct {
	db      *sql.DB
	storage config.StorageConfig
}

func NewFileHandler(db *sql.DB, storage config.StorageConfig) *FileHandler {
	return &FileHandler{db: db, storage: storage}
}

func (h *FileHandler) List(c *gin.Context) {
	rows, err := h.db.QueryContext(c.Request.Context(), `
		SELECT id, original_name, stored_name, category, mime_type, size, relative_path, created_at, updated_at
		FROM file_metadata
		ORDER BY created_at DESC, id DESC
	`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取文件列表失败"})
		return
	}
	defer rows.Close()

	files := make([]models.FileMeta, 0)
	for rows.Next() {
		var item models.FileMeta
		if err := rows.Scan(
			&item.ID,
			&item.OriginalName,
			&item.StoredName,
			&item.Category,
			&item.MimeType,
			&item.Size,
			&item.RelativePath,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "解析文件列表失败"})
			return
		}
		files = append(files, item)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取文件列表失败"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"files": files})
}

func (h *FileHandler) UploadFile(c *gin.Context) {
	h.upload(c, "file")
}

func (h *FileHandler) UploadImage(c *gin.Context) {
	h.upload(c, "image")
}

func (h *FileHandler) Download(c *gin.Context) {
	meta, ok := h.findFile(c, c.Param("id"))
	if !ok {
		return
	}

	fullPath, err := storage.FullPath(h.storage, meta)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "文件路径无效"})
		return
	}

	if _, err := os.Stat(fullPath); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			c.JSON(http.StatusNotFound, gin.H{"error": "本地文件不存在"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取本地文件失败"})
		return
	}

	disposition := mime.FormatMediaType("attachment", map[string]string{"filename": meta.OriginalName})
	if meta.Category == "image" && c.Query("preview") == "1" {
		disposition = mime.FormatMediaType("inline", map[string]string{"filename": meta.OriginalName})
	}

	c.Header("Content-Disposition", disposition)
	c.Header("Content-Type", meta.MimeType)
	c.File(fullPath)
}

func (h *FileHandler) Delete(c *gin.Context) {
	ctx := c.Request.Context()
	id, err := parseID(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "文件 ID 不正确"})
		return
	}

	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "删除文件失败"})
		return
	}
	defer tx.Rollback()

	meta, err := findFileByID(ctx, tx, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "文件不存在"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取文件信息失败"})
		return
	}

	fullPath, err := storage.FullPath(h.storage, meta)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "文件路径无效"})
		return
	}

	if err := os.Remove(fullPath); err != nil && !errors.Is(err, os.ErrNotExist) {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "删除本地文件失败"})
		return
	}

	if _, err := tx.ExecContext(ctx, `DELETE FROM file_metadata WHERE id = ?`, id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "删除数据库记录失败"})
		return
	}

	if err := tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "提交删除操作失败"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "文件已删除"})
}

func (h *FileHandler) upload(c *gin.Context, category string) {
	fileHeader, err := c.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请选择要上传的文件"})
		return
	}

	if fileHeader.Size <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "不能上传空文件"})
		return
	}

	opened, err := fileHeader.Open()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "读取上传文件失败"})
		return
	}
	defer opened.Close()

	mimeType, err := detectMimeType(opened)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "识别文件类型失败"})
		return
	}

	if category == "image" && !strings.HasPrefix(mimeType, "image/") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "图片上传区只允许上传图片文件"})
		return
	}

	if seeker, ok := opened.(io.Seeker); ok {
		if _, err := seeker.Seek(0, io.SeekStart); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "重置上传文件失败"})
			return
		}
	}

	originalName := cleanOriginalName(fileHeader.Filename)
	storedName := makeStoredName(originalName)
	baseDir := h.storage.FilesDir
	if category == "image" {
		baseDir = h.storage.ImagesDir
	}
	fullPath := filepath.Join(baseDir, storedName)

	if err := saveUploadedFile(fullPath, opened); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "保存文件失败"})
		return
	}

	meta, err := h.insertMeta(c.Request.Context(), models.FileMeta{
		OriginalName: originalName,
		StoredName:   storedName,
		Category:     category,
		MimeType:     mimeType,
		Size:         fileHeader.Size,
		RelativePath: storage.RelativePath(category, storedName),
	})
	if err != nil {
		_ = os.Remove(fullPath)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "保存文件记录失败"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{"file": meta})
}

func (h *FileHandler) insertMeta(ctx context.Context, meta models.FileMeta) (models.FileMeta, error) {
	now := time.Now()
	result, err := h.db.ExecContext(ctx, `
		INSERT INTO file_metadata
			(original_name, stored_name, category, mime_type, size, relative_path, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)
	`, meta.OriginalName, meta.StoredName, meta.Category, meta.MimeType, meta.Size, meta.RelativePath, now, now)
	if err != nil {
		return models.FileMeta{}, err
	}

	id, err := result.LastInsertId()
	if err != nil {
		return models.FileMeta{}, err
	}

	meta.ID = uint64(id)
	meta.CreatedAt = now
	meta.UpdatedAt = now
	return meta, nil
}

func (h *FileHandler) findFile(c *gin.Context, rawID string) (models.FileMeta, bool) {
	id, err := parseID(rawID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "文件 ID 不正确"})
		return models.FileMeta{}, false
	}

	meta, err := findFileByID(c.Request.Context(), h.db, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "文件不存在"})
			return models.FileMeta{}, false
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取文件信息失败"})
		return models.FileMeta{}, false
	}

	return meta, true
}

type queryer interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func findFileByID(ctx context.Context, q queryer, id uint64) (models.FileMeta, error) {
	var item models.FileMeta
	err := q.QueryRowContext(ctx, `
		SELECT id, original_name, stored_name, category, mime_type, size, relative_path, created_at, updated_at
		FROM file_metadata
		WHERE id = ?
	`, id).Scan(
		&item.ID,
		&item.OriginalName,
		&item.StoredName,
		&item.Category,
		&item.MimeType,
		&item.Size,
		&item.RelativePath,
		&item.CreatedAt,
		&item.UpdatedAt,
	)
	return item, err
}

func parseID(raw string) (uint64, error) {
	id, err := strconv.ParseUint(raw, 10, 64)
	if err != nil || id == 0 {
		return 0, fmt.Errorf("invalid id")
	}
	return id, nil
}

func detectMimeType(file multipart.File) (string, error) {
	buffer := make([]byte, 512)
	n, err := file.Read(buffer)
	if err != nil && !errors.Is(err, io.EOF) {
		return "", err
	}
	if n == 0 {
		return "application/octet-stream", nil
	}
	return http.DetectContentType(buffer[:n]), nil
}

func cleanOriginalName(name string) string {
	name = strings.ReplaceAll(name, "\\", "/")
	name = filepath.Base(name)
	if strings.TrimSpace(name) == "" || name == "." || name == "/" {
		return "unnamed"
	}
	return name
}

func makeStoredName(originalName string) string {
	ext := strings.ToLower(filepath.Ext(originalName))
	return fmt.Sprintf("%d-%s%s", time.Now().UnixNano(), randomSuffix(), ext)
}

func randomSuffix() string {
	bytes := make([]byte, 8)
	if _, err := rand.Read(bytes); err != nil {
		return strconv.FormatInt(time.Now().UnixNano(), 36)
	}
	return hex.EncodeToString(bytes)
}

func saveUploadedFile(path string, src multipart.File) error {
	dst, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644)
	if err != nil {
		return err
	}
	defer dst.Close()

	_, err = io.Copy(dst, src)
	return err
}
