const mongoose = require("mongoose");

const PredictionSchema = new mongoose.Schema({
  age: Number,
  sex: Number,
  cp: Number,
  trestbps: Number,
  chol: Number,
  fbs: Number,
  restecg: Number,
  thalach: Number,
  exang: Number,
  oldpeak: Number,
  slope: Number,
  ca: Number,
  thal: Number,

  prediction: Number,
  prediction_label: String,
  risk_level: String,
  risk_score: Number,
  confidence: Number,
  explanation: String,

  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("Prediction", PredictionSchema);
