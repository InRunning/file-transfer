package main

import (
	"crypto/sha256"
	"encoding/hex"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"

	"file-transfer/backend/internal/config"
	"file-transfer/backend/internal/database"
	"file-transfer/backend/internal/handlers"
	"file-transfer/backend/internal/middleware"
	"file-transfer/backend/internal/storage"

	"github.com/gin-gonic/gin"
)

func main() {
	configPath := flag.String("config", "", "path to local.yaml")
	flag.Parse()

	cfg, loadedPath, err := config.Load(*configPath)
	if err != nil {
		log.Fatalf("load config failed: %v", err)
	}

	if err := storage.EnsureDirs(cfg.Storage.FilesDir, cfg.Storage.ImagesDir); err != nil {
		log.Fatalf("create storage dirs failed: %v", err)
	}

	db, err := database.Open(cfg.MySQL)
	if err != nil {
		log.Fatalf("connect mysql failed: %v", err)
	}
	defer db.Close()

	appToken := makeToken(cfg.Auth.Password)
	fileHandler := handlers.NewFileHandler(db, cfg.Storage)
	authHandler := handlers.NewAuthHandler(cfg.Auth.Password, appToken)
	authMiddleware := middleware.Auth(appToken)

	router := gin.Default()
	router.MaxMultipartMemory = 64 << 20

	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	api := router.Group("/api")
	api.POST("/auth/login", authHandler.Login)

	protected := api.Group("")
	protected.Use(authMiddleware)
	protected.GET("/files", fileHandler.List)
	protected.POST("/files/upload", fileHandler.UploadFile)
	protected.POST("/images/upload", fileHandler.UploadImage)
	protected.GET("/files/:id/download", fileHandler.Download)
	protected.DELETE("/files/:id", fileHandler.Delete)

	addr := fmt.Sprintf(":%d", cfg.Server.Port)
	absConfigPath, _ := filepath.Abs(loadedPath)
	log.Printf("config: %s", absConfigPath)
	log.Printf("storage files=%s images=%s", cfg.Storage.FilesDir, cfg.Storage.ImagesDir)
	log.Printf("server listening on http://localhost%s", addr)
	if err := router.Run(addr); err != nil {
		log.Fatal(err)
	}
}

func makeToken(password string) string {
	salt := os.Getenv("FILE_TRANSFER_TOKEN_SALT")
	if salt == "" {
		salt = "file-transfer-local-token"
	}

	sum := sha256.Sum256([]byte(salt + ":" + password))
	return hex.EncodeToString(sum[:])
}
