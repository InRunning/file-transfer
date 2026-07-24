package config

import (
	"errors"
	"fmt"
	"os"

	"gopkg.in/yaml.v3"
)

type Config struct {
	Server  ServerConfig  `yaml:"server"`
	MySQL   MySQLConfig   `yaml:"mysql"`
	Storage StorageConfig `yaml:"storage"`
	Auth    AuthConfig    `yaml:"auth"`
}

type ServerConfig struct {
	Port int `yaml:"port"`
}

type MySQLConfig struct {
	Host     string `yaml:"host"`
	Port     int    `yaml:"port"`
	User     string `yaml:"user"`
	Password string `yaml:"password"`
	Database string `yaml:"database"`
}

type StorageConfig struct {
	FilesDir  string `yaml:"files_dir"`
	ImagesDir string `yaml:"images_dir"`
}

type AuthConfig struct {
	Password string `yaml:"password"`
}

func Load(path string) (*Config, string, error) {
	candidates := []string{}
	if path != "" {
		candidates = append(candidates, path)
	} else {
		candidates = append(candidates, "local.yaml", "../local.yaml", "../../local.yaml")
	}

	var lastErr error
	for _, candidate := range candidates {
		content, err := os.ReadFile(candidate)
		if err != nil {
			lastErr = err
			continue
		}

		cfg := defaultConfig()
		if err := yaml.Unmarshal(content, &cfg); err != nil {
			return nil, candidate, err
		}

		if err := validate(cfg); err != nil {
			return nil, candidate, err
		}

		return &cfg, candidate, nil
	}

	if lastErr == nil {
		lastErr = errors.New("no config path provided")
	}
	return nil, "", fmt.Errorf("local.yaml not found: %w", lastErr)
}

func defaultConfig() Config {
	return Config{
		Server: ServerConfig{Port: 8080},
		MySQL: MySQLConfig{
			Host:     "127.0.0.1",
			Port:     3306,
			User:     "root",
			Database: "file_transfer",
		},
		Storage: StorageConfig{
			FilesDir:  "./files",
			ImagesDir: "./images",
		},
	}
}

func validate(cfg Config) error {
	if cfg.Server.Port <= 0 {
		return errors.New("server.port must be greater than 0")
	}
	if cfg.MySQL.Host == "" {
		return errors.New("mysql.host is required")
	}
	if cfg.MySQL.Port <= 0 {
		return errors.New("mysql.port must be greater than 0")
	}
	if cfg.MySQL.User == "" {
		return errors.New("mysql.user is required")
	}
	if cfg.MySQL.Database == "" {
		return errors.New("mysql.database is required")
	}
	if cfg.Storage.FilesDir == "" {
		return errors.New("storage.files_dir is required")
	}
	if cfg.Storage.ImagesDir == "" {
		return errors.New("storage.images_dir is required")
	}
	if cfg.Auth.Password == "" {
		return errors.New("auth.password is required")
	}
	return nil
}
