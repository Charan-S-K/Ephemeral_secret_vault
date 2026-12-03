package main

import (
	"cipher/database"
	"cipher/text"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

func loadEnv() error {
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

func validateEnv() error {
	required := []string{"MONGODB_URI", "DATABASE", "COLLECTION", "KEY"}
	var missing []string
	for _, name := range required {
		if strings.TrimSpace(os.Getenv(name)) == "" {
			missing = append(missing, name)
		}
	}
	if len(missing) > 0 {
		return fmt.Errorf("missing required environment variable(s): %s", strings.Join(missing, ", "))
	}
	return nil
}

type Front struct {
	Values    string    `json:"data"`
	ExpiresAt time.Time `json:"expires_at"`
	Max       int       `json:"maxView"`
}

func SecretPost(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	w.Header().Set("Content-Type", "application/json")

	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Method Not Allowed",
		})
		return
	}

	if err := loadEnv(); err != nil {
		fmt.Println("Not able to load the Env:", err)
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Environment loading failed",
		})
		return
	}

	var front Front
	if err := json.NewDecoder(r.Body).Decode(&front); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Invalid JSON request",
		})
		return
	}
	defer r.Body.Close()

	if strings.TrimSpace(front.Values) == "" {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Secret cannot be empty",
		})
		return
	}

	if !front.ExpiresAt.After(time.Now()) {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Expiry time must be in the future",
		})
		return
	}

	if front.Max <= 0 {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Maximum views must be greater than zero",
		})
		return
	}

	id, err := text.GenerateId()
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Error in generating ID",
		})
		return
	}

	key := os.Getenv("KEY")
	if key == "" {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Encryption key not configured",
		})
		return
	}

	encrypt, nonce, err := text.Encrypt(key, front.Values)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Error in Encrypting",
		})
		return
	}

	secret := database.Secret{
		SecretID:      id,
		Ciphertext:    encrypt,
		Nonce:         nonce,
		CreatedAt:     time.Now(),
		ExpiresAt:     front.ExpiresAt,
		MaxViews:      front.Max,
		Views:         0,
		BurnAfterRead: true,
	}

	dataMsg, err := database.Add(secret)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Unable to insert into database",
		})
		return
	}

	if dataMsg["message"] == "Secret already exists" {
		w.WriteHeader(http.StatusConflict)
		json.NewEncoder(w).Encode(map[string]string{
			"message": dataMsg["message"],
		})
		return
	}

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{
		"message":  "Successful",
		"secretid": id,
	})
}

func GetSecret(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
	w.Header().Set("Content-Type", "application/json")

	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}

	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Method Not Allowed",
		})
		return
	}

	ID := r.PathValue("secretID")
	if ID == "" {
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Secret ID is required",
		})
		return
	}

	secret, dataMsg, err := database.FindID(ID)
	if err != nil {
		status := http.StatusInternalServerError
		if dataMsg != nil && dataMsg["message"] == "Secret Not Found" {
			status = http.StatusNotFound
		}

		w.WriteHeader(status)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Unable to retrieve secret",
		})
		return
	}

	if dataMsg["message"] == "It is Expired" {
		w.WriteHeader(http.StatusGone)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Secret has expired",
		})
		return
	}

	key := os.Getenv("KEY")
	if key == "" {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Encryption key not configured",
		})
		return
	}

	dec, err := text.Decrpt(key, secret.Ciphertext, secret.Nonce)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Error decrypting secret",
		})
		return
	}

	changeMsg, err := database.Change(secret.SecretID)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Unable to update view count",
		})
		return
	}

	if changeMsg["message"] != "Successfully Updated" {
		w.WriteHeader(http.StatusConflict)
		json.NewEncoder(w).Encode(map[string]string{
			"message": "Maximum views reached or secret not found",
		})
		return
	}

	if secret.BurnAfterRead {
		_, err = database.Remove(secret.SecretID)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(map[string]string{
				"message": "Error deleting secret after read",
			})
			return
		}
	}

	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(map[string]string{
		"message": "Successful",
		"text":    string(dec),
	})
}

func main() {
	if err := loadEnv(); err != nil {
		fmt.Println("Environment loading failed:", err)
		os.Exit(1)
	}
	if err := validateEnv(); err != nil {
		fmt.Println("Configuration error:", err)
		os.Exit(1)
	}

	http.HandleFunc("/", SecretPost)
	http.HandleFunc("/message/{secretID}", GetSecret)

	port := strings.TrimSpace(os.Getenv("PORT"))
	if port == "" {
		port = "8080"
	}

	fmt.Printf("Server running on :%s\n", port)
	if err := http.ListenAndServe(":"+port, nil); err != nil {
		fmt.Println("Server error:", err)
		os.Exit(1)
	}
}
