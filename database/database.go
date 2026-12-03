package database

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/joho/godotenv"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type Secret struct {
	ID            bson.ObjectID `bson:"_id,omitempty"`
	SecretID      string        `bson:"secret_id"`
	Ciphertext    []byte        `bson:"ciphertext"`
	Nonce         []byte        `bson:"nonce"`
	CreatedAt     time.Time     `bson:"created_at"`
	ExpiresAt     time.Time     `bson:"expires_at"`
	MaxViews      int           `bson:"max_views"`
	Views         int           `bson:"views"`
	BurnAfterRead bool          `bson:"burn_after_read"`
}

func Data() (*mongo.Client, error) {
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}

	uri := strings.TrimSpace(os.Getenv("MONGODB_URI"))
	if uri == "" {
		return nil, errors.New("MONGODB_URI environment variable is not set")
	}
	if strings.TrimSpace(os.Getenv("DATABASE")) == "" {
		return nil, errors.New("DATABASE environment variable is not set")
	}
	if strings.TrimSpace(os.Getenv("COLLECTION")) == "" {
		return nil, errors.New("COLLECTION environment variable is not set")
	}

	client, err := mongo.Connect(options.Client().ApplyURI(uri))
	if err != nil {
		return nil, err
	}

	cxn, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	err = client.Ping(cxn, nil)
	if err != nil {
		defer client.Disconnect(context.Background())
		return nil, err
	}

	return client, nil
}

func Add(values Secret) (map[string]string, error) {
	var test Secret
	client, err := Data()
	if err != nil {
		return nil, err
	}
	cxn, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	defer client.Disconnect(context.Background())

	base := client.Database(os.Getenv("DATABASE"))

	collection := base.Collection(os.Getenv("COLLECTION"))
	err = collection.FindOne(cxn, bson.M{"secret_id": values.SecretID}).Decode(&test)

	if err == nil {
		return map[string]string{
			"message": "Secret already exists",
		}, nil
	}

	if !errors.Is(err, mongo.ErrNoDocuments) {
		return nil, err
	}

	result, err := collection.InsertOne(cxn, values)

	if err != nil {
		return nil, err
	}

	fmt.Println("InsertID:", result.InsertedID)
	msg := map[string]string{
		"message": "Successfully Inserted",
	}
	// fmt.Println(client)
	return msg, nil
}

func FindID(secret string) (Secret, map[string]string, error) {
	client, err := Data()
	var test Secret
	if err != nil {
		return test, nil, err
	}
	defer client.Disconnect(context.Background())
	cxn, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	base := client.Database(os.Getenv("DATABASE"))
	collection := base.Collection(os.Getenv("COLLECTION"))

	err = collection.FindOne(cxn, bson.M{"secret_id": secret}).Decode(&test)

	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return test, map[string]string{
				"message": "Secret Not Found",
			}, err
		}

		// Case 2: Any other database or decoding error
		return test, map[string]string{
			"message": "Failed to retrieve secret",
		}, err
	}
	if !time.Now().Before(test.ExpiresAt) {
		msg := map[string]string{"message": "It is Expired"}
		var t Secret
		return t, msg, nil
	}
	msg := map[string]string{
		"message": "Found",
	}
	return test, msg, nil
}

func Remove(ID string) (map[string]string, error) {
	client, err := Data()
	if err != nil {
		return map[string]string{"message": "Client Connection error"}, err
	}
	defer client.Disconnect(context.Background())
	cxn, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	base := client.Database(os.Getenv("DATABASE"))
	collection := base.Collection(os.Getenv("COLLECTION"))

	result, err := collection.DeleteOne(cxn, bson.M{"secret_id": ID})
	if err != nil {
		msg := map[string]string{
			"message": "Error in deleting the document",
		}
		return msg, err
	}
	if result.DeletedCount == 1 {
		msg := map[string]string{
			"message": "Successful in Deleting",
		}
		return msg, nil
	}
	// fmt.Println(result.Acknowledged)
	msg := map[string]string{
		"message": "No such document",
	}
	return msg, nil
}

func Change(ID string) (map[string]string, error) {
	client, err := Data()
	if err != nil {
		return map[string]string{
			"message": "Error in Client Connection",
		}, err
	}
	defer client.Disconnect(context.Background())

	cxn, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	base := client.Database(os.Getenv("DATABASE"))
	collection := base.Collection(os.Getenv("COLLECTION"))

	filter := bson.M{
		"secret_id": ID,
		"$expr": bson.M{
			"$lt": []any{"$views", "$max_views"},
		},
	}

	update := bson.M{
		"$inc": bson.M{
			"views": 1,
		},
	}

	result, err := collection.UpdateOne(cxn, filter, update)
	if err != nil {
		return map[string]string{
			"message": "Unable to update",
		}, err
	}

	if result.MatchedCount == 0 {
		return map[string]string{
			"message": "Secret not found or maximum views reached",
		}, nil
	}

	return map[string]string{
		"message": "Successfully Updated",
	}, nil
}
