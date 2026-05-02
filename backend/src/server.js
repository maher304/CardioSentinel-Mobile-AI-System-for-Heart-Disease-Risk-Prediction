const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const User = require("./models/User");
const Prediction = require("./models/prediction");
const axios = require("axios");

const app = express();
app.use(cors());
app.use(express.json());

const MODEL_API = "http://192.168.0.53:8000/api/predict";
const AGENT_API = "http://localhost:5678/webhook-test/cardio-explain";

/* connexion mongo */
mongoose.connect(
  "mongodb+srv://maherbenammar304_db_user:h2pmMdZkE7nzsTZT@cluster0.ib9ruc1.mongodb.net/healthApp",
  {},
);

const MeasurementSchema = new mongoose.Schema({
  heartRate: Number,
  spo2: Number,
  bp: String,
  temperature: Number,
  createdAt: Date,
});

const Measurement = mongoose.model(
  "Measurement",
  MeasurementSchema,
  "measurements",
);

/* REGISTER */
app.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = new User({
      name,
      email,
      password: hashedPassword,
    });

    await user.save();

    res.json({ message: "User created successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/* LOGIN */
app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });

    if (!user) return res.status(404).json({ error: "User not found" });

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) return res.status(400).json({ error: "Wrong password" });

    const token = jwt.sign({ id: user._id }, "SECRET_KEY");

    res.json({
      message: "Login success",
      token,
      user,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// routes ai
app.post("/predict", async (req, res) => {
  try {
    const data = req.body;

    console.log("\n📥 [NODE] Data received from mobile:");
    console.log(data);

    // Call the FastAPI model
    console.log("\n🚀 [NODE] Sending data to FastAPI...");

    const response = await axios.post(MODEL_API, {
      age: data.age,
      sex: data.sex,
      cp: data.cp,
      trestbps: data.trestbps,
      chol: data.chol,
      fbs: data.fbs,
      restecg: data.restecg,
      thalach: data.thalach,
      exang: data.exang,
      oldpeak: data.oldpeak,
      slope: data.slope,
      ca: data.ca,
      thal: data.thal,
      apply_mlkf: false,
    });

    const aiResult = response.data;

    console.log(" [NODE] FastAPI prediction:");
    console.log(aiResult);

    res.json({
      success: true,
      prediction: aiResult,
    });
  } catch (err) {
    console.log("❌ ERROR:", err.message);

    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

app.post("/save", async (req, res) => {
  console.log("\n================ SAVE ROUTE =================");

  try {
    console.log("📥 Request received");

    const data = req.body;

    console.log("📦 Data received from mobile:");
    console.log(JSON.stringify(data, null, 2));

    if (!data) {
      console.log("❌ No data received");
      return res.status(400).json({ error: "No data received" });
    }

    console.log("🔎 Extracting prediction data...");

    const predictionData = data.prediction || {};

    console.log("📊 Prediction data:");
    console.log(predictionData);

    console.log("🧱 Creating MongoDB document...");

    const newPrediction = new Prediction({
      age: data.age,
      sex: data.sex,
      cp: data.cp,
      trestbps: data.trestbps,
      chol: data.chol,
      fbs: data.fbs,
      restecg: data.restecg,
      thalach: data.thalach,
      exang: data.exang,
      oldpeak: data.oldpeak,
      slope: data.slope,
      ca: data.ca,
      thal: data.thal,

      prediction: predictionData.prediction,
      prediction_label: predictionData.prediction_label,
      risk_level: predictionData.risk_level,
      risk_score: predictionData.risk_score,
      confidence: predictionData.confidence,
      explanation: predictionData.explanation,
    });

    console.log("🧾 Mongo document created:");
    console.log(newPrediction);

    console.log("💾 Saving to MongoDB...");

    const saved = await newPrediction.save();

    console.log("✅ Data successfully saved!");
    console.log("🆔 MongoDB ID:", saved._id);

    res.json({
      success: true,
      message: "Prediction saved successfully",
      data: saved,
    });
  } catch (err) {
    console.log("❌ SAVE ERROR OCCURRED");
    console.log("Error message:", err.message);
    console.log("Full error:", err);

    res.status(500).json({
      success: false,
      error: err.message,
    });
  }

  console.log("=============================================\n");
});

app.get("/latest-prediction", async (req, res) => {
  try {
    const latestPrediction = await Prediction.findOne().sort({ createdAt: -1 });

    res.json({
      success: true,
      data: latestPrediction,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/* API pour recuperer les donnees */
app.get("/measurements", async (req, res) => {
  try {
    const now = new Date();

    const startTime = new Date("2026-04-12T12:48:00Z");

    const data = await Measurement.find({
      createdAt: { $gte: startTime, $lte: now },
    }).sort({ createdAt: 1 });

    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/test", async (req, res) => {
  const data = await Measurement.find();
  res.json(data);
});

app.listen(5000, () => {
  console.log("Server running on port 5000");
});
