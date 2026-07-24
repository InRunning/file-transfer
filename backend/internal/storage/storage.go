package storage

import (
	"fmt"
	"os"
	"path/filepath"

	"file-transfer/backend/internal/config"
	"file-transfer/backend/internal/models"
)

func EnsureDirs(filesDir, imagesDir string) error {
	if err := os.MkdirAll(filesDir, 0755); err != nil {
		return fmt.Errorf("create files dir: %w", err)
	}
	if err := os.MkdirAll(imagesDir, 0755); err != nil {
		return fmt.Errorf("create images dir: %w", err)
	}
	return nil
}

func RelativePath(category, storedName string) string {
	if category == "image" {
		return filepath.ToSlash(filepath.Join("images", storedName))
	}
	return filepath.ToSlash(filepath.Join("files", storedName))
}

func FullPath(cfg config.StorageConfig, meta models.FileMeta) (string, error) {
	baseDir := cfg.FilesDir
	if meta.Category == "image" {
		baseDir = cfg.ImagesDir
	} else if meta.Category != "file" {
		return "", fmt.Errorf("unsupported file category: %s", meta.Category)
	}

	cleanName := filepath.Base(meta.StoredName)
	if cleanName == "." || cleanName == string(filepath.Separator) || cleanName != meta.StoredName {
		return "", fmt.Errorf("invalid stored filename")
	}

	fullPath := filepath.Join(baseDir, cleanName)
	if !isWithinDir(baseDir, fullPath) {
		return "", fmt.Errorf("invalid storage path")
	}

	return fullPath, nil
}

func isWithinDir(baseDir, targetPath string) bool {
	absBase, err := filepath.Abs(baseDir)
	if err != nil {
		return false
	}
	absTarget, err := filepath.Abs(targetPath)
	if err != nil {
		return false
	}

	rel, err := filepath.Rel(absBase, absTarget)
	if err != nil {
		return false
	}
	return rel == "." || (rel != "" && rel != ".." && !startsWithDotDot(rel))
}

func startsWithDotDot(path string) bool {
	return path == ".." || len(path) > 3 && path[:3] == ".."+string(filepath.Separator)
}
