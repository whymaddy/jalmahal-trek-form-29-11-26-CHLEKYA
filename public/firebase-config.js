// Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyC24qOP7KS_D3J0v_1sYagGcVzBphfLEaM",
  authDomain: "chlekya-form.firebaseapp.com",
  projectId: "chlekya-form",
  storageBucket: "chlekya-form.firebasestorage.app",
  messagingSenderId: "423928262541",
  appId: "1:423928262541:web:9a8f053fbb38a29e1a97c4"
};

// Initialize Firebase if SDK is loaded
let firebaseApp = null;
let firestoreDb = null;
let firebaseStorage = null;

try {
  if (typeof firebase !== "undefined" && firebase.apps) {
    if (!firebase.apps.length) {
      firebaseApp = firebase.initializeApp(firebaseConfig);
    } else {
      firebaseApp = firebase.app();
    }
    if (firebase.firestore) {
      firestoreDb = firebase.firestore();
    }
    if (firebase.storage) {
      firebaseStorage = firebase.storage();
      if (typeof firebaseStorage.setMaxUploadRetryTime === "function") {
        firebaseStorage.setMaxUploadRetryTime(3000);
      }
      if (typeof firebaseStorage.setMaxOperationRetryTime === "function") {
        firebaseStorage.setMaxOperationRetryTime(3000);
      }
    }
  }
} catch (e) {
  console.warn("Firebase initialization warning:", e);
}
