package text

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/hex"
)

func GenerateId() (string, error) {
	bytes := make([]byte, 16)

	_, err := rand.Read(bytes)

	if err != nil {
		return "", err
	}

	id := hex.EncodeToString(bytes)

	return id, nil
}

func GenerateKey() ([]byte, error) {
	key := make([]byte, 32)

	_, err := rand.Read(key)

	if err != nil {
		return nil, err
	}
	return key, nil
}

func Encrypt(key, message string) ([]byte, []byte, error) {
	K, err := hex.DecodeString(key)
	if err != nil {
		return nil, nil, err
	}
	block, err := aes.NewCipher(K)
	if err != nil {
		return nil, nil, err
	}

	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, nil, err
	}

	nounce := make([]byte, gcm.NonceSize())

	_, err = rand.Read(nounce)
	if err != nil {
		return nil, nil, err
	}

	msg := []byte(message)

	encry := gcm.Seal(nil, nounce, msg, nil)

	return encry, nounce, nil
}

func Decrpt(key string, en, nounce []byte) ([]byte, error) {
	k, err := hex.DecodeString(key)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(k)

	if err != nil {
		return nil, err
	}

	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	msg, err := gcm.Open(nil, nounce, en, nil)

	if err != nil {
		return nil, err
	}

	return msg, nil
}
