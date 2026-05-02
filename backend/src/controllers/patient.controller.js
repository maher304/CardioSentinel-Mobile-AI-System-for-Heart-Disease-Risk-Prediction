const { getPrediction } = require("../ai.service");

exports.addPatientData = async (req, res) => {
  const patientData = req.body;

  const prediction = await getPrediction(patientData);

  const newData = {
    ...patientData,
    prediction: prediction,
  };

  await PatientData.create(newData);

  res.json(newData);
};
