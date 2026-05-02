const mongoose = require("mongoose");

const MeasurementSchema = new mongoose.Schema({
  userId: String,
  heartRate: Number,
  spo2: Number,
  bp: String,
  temperature: Number,
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// 👇 export model
module.exports = mongoose.model(
  "Measurement",
  MeasurementSchema,
  "measurements",
);
