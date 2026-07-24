package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

type AuthHandler struct {
	password string
	token    string
}

type loginRequest struct {
	Password string `json:"password"`
}

func NewAuthHandler(password, token string) *AuthHandler {
	return &AuthHandler{password: password, token: token}
}

func (h *AuthHandler) Login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求格式不正确"})
		return
	}

	if req.Password != h.password {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "密码不正确"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"token": h.token})
}
