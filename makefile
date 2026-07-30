SHELL := /bin/bash
export PATH := /usr/local/go/bin:$(PATH)

DEPLOY_BRANCH ?= main
BACKEND_SERVICE ?= file-transfer.service
BACKEND_PORT ?= 18293
FRONTEND_PORT ?= 18292

.PHONY: deploy
deploy:
	@set -euo pipefail; \
	echo "[deploy] pulling $(DEPLOY_BRANCH)"; \
	git pull --ff-only origin "$(DEPLOY_BRANCH)"; \
	echo "[deploy] building frontend"; \
	cd frontend; \
	npm ci --no-audit --no-fund; \
	npm run build; \
	cd ..; \
	echo "[deploy] building backend"; \
	mkdir -p backend/bin; \
	cd backend; \
	go build -o bin/file-transfer-server.new ./cmd/server; \
	mv bin/file-transfer-server.new bin/file-transfer-server; \
	cd ..; \
	echo "[deploy] restarting backend"; \
	systemctl restart "$(BACKEND_SERVICE)"; \
	echo "[deploy] checking health"; \
	curl -fsS --retry 10 --retry-delay 1 "http://127.0.0.1:$(BACKEND_PORT)/health" >/dev/null; \
	curl -fsSI --retry 10 --retry-delay 1 "http://127.0.0.1:$(FRONTEND_PORT)/" >/dev/null; \
	systemctl is-active --quiet "$(BACKEND_SERVICE)"; \
	echo "[deploy] ok"
