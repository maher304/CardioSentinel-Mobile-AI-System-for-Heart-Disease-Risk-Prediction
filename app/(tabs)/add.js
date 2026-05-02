import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import { useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export default function AddScreen() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  //  Generate random patient data
  const generateRandomData = () => {
    const randomData = {
      age: Math.floor(Math.random() * 40 + 30),
      sex: Math.random() > 0.5 ? 1 : 0,
      cp: Math.floor(Math.random() * 4),
      trestbps: Math.floor(Math.random() * 60 + 100),
      chol: Math.floor(Math.random() * 200 + 150),
      fbs: Math.random() > 0.5 ? 1 : 0,
      restecg: Math.floor(Math.random() * 3),
      thalach: Math.floor(Math.random() * 80 + 120),
      exang: Math.random() > 0.5 ? 1 : 0,
      oldpeak: parseFloat((Math.random() * 3).toFixed(1)),
      slope: Math.floor(Math.random() * 3),
      ca: Math.floor(Math.random() * 4),
      thal: Math.floor(Math.random() * 4),
    };

    setData(randomData);
    setResult(null); // reset result
  };

  const sendToDatabase = async () => {
    if (!data) {
      Alert.alert("Erreur", "Génère d'abord des données !");
      return;
    }

    try {
      setLoading(true);

      const response = await axios.post("http://192.168.0.53:5000/save", {
        ...data,
        prediction: result,
      });

      console.log("Données enregistrées :", response.data);

      Alert.alert("Succès", "Données enregistrées dans MongoDB");
    } catch (err) {
      console.log(err.message);
      Alert.alert("Erreur", "Impossible d'enregistrer les données");
    } finally {
      setLoading(false);
    }
  };

  //  Send to Node.js → FastAPI
  const sendToModel = async () => {
    if (!data) {
      Alert.alert("Erreur", "Génère d'abord des données !");
      return;
    }

    try {
      setLoading(true);

      const response = await axios.post(
        "http://192.168.0.53:5000/predict",
        data,
      );

      const ai = response.data.prediction;
      setResult(ai);

      // 💾 save for index.js
      await AsyncStorage.setItem("ai_result", JSON.stringify(ai));

      console.log("AI RESULT:", ai);
    } catch (err) {
      console.log(err.message);
      Alert.alert("Erreur", "Backend IA non connecté");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}> CardioSentinel AI Test</Text>

      {/* Generate button */}
      <TouchableOpacity style={styles.btn} onPress={generateRandomData}>
        <Text style={styles.btnText}> Générer données</Text>
      </TouchableOpacity>

      {/* Data preview */}
      {data && (
        <View style={styles.card}>
          <Text style={styles.text}>Age: {data.age}</Text>
          <Text style={styles.text}>Sex: {data.sex}</Text>
          <Text style={styles.text}>CP: {data.cp}</Text>
          <Text style={styles.text}>BP: {data.trestbps}</Text>
          <Text style={styles.text}>Chol: {data.chol}</Text>
          <Text style={styles.text}>HR: {data.thalach}</Text>
          <Text style={styles.text}>Oldpeak: {data.oldpeak}</Text>
        </View>
      )}

      {/* Send button */}
      <TouchableOpacity
        style={[styles.btn, { backgroundColor: "green" }]}
        onPress={sendToModel}
      >
        <Text style={styles.btnText}>
          {loading ? " Analyse IA..." : " Envoyer au modèle IA"}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.btn, { backgroundColor: "#f59e0b" }]}
        onPress={sendToDatabase}
      >
        <Text style={styles.btnText}>enregistrer les predict</Text>
      </TouchableOpacity>

      {/*  RESULT DISPLAY */}
      {result && (
        <View style={styles.resultCard}>
          <Text style={styles.resultTitle}> Résultat IA</Text>

          <Text style={styles.resultText}>
            Prediction: {result.prediction_label}
          </Text>

          <Text style={styles.resultText}>Risk Level: {result.risk_level}</Text>

          <Text style={styles.resultText}>Risk Score: {result.risk_score}</Text>

          <Text style={styles.resultText}>Confidence: {result.confidence}</Text>
        </View>
      )}

      {result?.explanation && (
        <View style={styles.resultCard}>
          <Text style={styles.resultTitle}>🤖 AI Agent Analysis</Text>

          <Text style={styles.resultText}>
            {typeof result.explanation === "string"
              ? result.explanation
              : JSON.stringify(result.explanation, null, 2)}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    backgroundColor: "#b7bcc8ff",
  },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    color: "white",
    marginBottom: 20,
  },
  btn: {
    backgroundColor: "#2563eb",
    padding: 15,
    borderRadius: 10,
    marginBottom: 15,
    alignItems: "center",
  },
  btnText: {
    color: "white",
    fontWeight: "bold",
  },
  card: {
    backgroundColor: "#1e293b",
    padding: 15,
    borderRadius: 10,
    marginBottom: 20,
  },
  text: {
    color: "white",
    marginBottom: 5,
  },
});
