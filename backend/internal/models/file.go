package models

import "time"

type FileMeta struct {
	ID           uint64    `json:"id"`
	OriginalName string    `json:"original_name"`
	StoredName   string    `json:"stored_name"`
	Category     string    `json:"category"`
	MimeType     string    `json:"mime_type"`
	Size         int64     `json:"size"`
	RelativePath string    `json:"relative_path"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}
