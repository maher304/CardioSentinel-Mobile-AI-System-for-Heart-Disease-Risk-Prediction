const express = require("express");
const router = express.Router();

const patientController = require("../controllers/patient.controller");
const auth = require("../middlewares/auth.middleware");

router.post("/data", auth, patientController.addData);
router.get("/my-data", auth, patientController.getMyData);

module.exports = router;