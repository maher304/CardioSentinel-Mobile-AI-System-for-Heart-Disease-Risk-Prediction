const mongoose = require("mongoose");

const PatientDataSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  },

  heartRate: Number,
  spo2: Number,
  bloodPressure: String,

  timestamp: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model("PatientData", PatientDataSchema);