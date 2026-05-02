const axios = require("axios");

async function getPrediction(data) {
  try {

    const response = await axios.post(
      "http://localhost:8000/predict",
      data
    );

    return response.data;

  } catch (error) {

    console.error("AI error:", error.message);
    return null;

  }
}

module.exports = { getPrediction };