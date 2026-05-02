"""
IoT Patient Heart Disease Monitoring — FastAPI Backend
=====================================================
Loads the trained CASNN model and serves real-time predictions.

Endpoints:
  GET  /                  → Dashboard UI
  POST /api/predict       → Single patient prediction
  POST /api/wearable      → Accept wearable device stream (partial features)
  GET  /api/status        → Server + model status
  GET  /api/history       → Recent prediction history
"""

import os
import sys
import time
import json
from datetime import datetime
from pathlib import Path
from typing import Optional, List, Dict, Any
from collections import deque

import numpy as np
import torch
import torch.nn as nn
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Import model components from model.py
# ---------------------------------------------------------------------------
sys.path.insert(0, str(Path(__file__).parent))
from model import CASNN, SurrogateSpike, LIFLayer, mlkf_robust_smooth

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
MODEL_PATH = os.environ.get("MODEL_PATH", "casnn_selected_features.pt")
MASK_PATH = os.environ.get("MASK_PATH", "selected_mask.npy")
DEVICE = os.environ.get("DEVICE", "cuda" if torch.cuda.is_available() else "cpu")

# All 13 feature columns in the original dataset order
ALL_FEATURES = [
    "age", "sex", "cp", "trestbps", "chol", "fbs",
    "restecg", "thalach", "exang", "oldpeak", "slope", "ca", "thal"
]

# Feature metadata for validation and UI
FEATURE_META = {
    "age":      {"label": "Age", "unit": "years", "min": 20, "max": 100, "step": 1, "default": 55, "source": "profile", "type": "number"},
    "sex":      {"label": "Sex", "unit": "", "min": 0, "max": 1, "step": 1, "default": 1, "source": "profile", "type": "select",
                 "options": [{"value": 0, "label": "Female"}, {"value": 1, "label": "Male"}]},
    "cp":       {"label": "Chest Pain Type", "unit": "", "min": 0, "max": 3, "step": 1, "default": 0, "source": "clinician", "type": "select",
                 "options": [{"value": 0, "label": "Typical Angina"}, {"value": 1, "label": "Atypical Angina"},
                             {"value": 2, "label": "Non-anginal Pain"}, {"value": 3, "label": "Asymptomatic"}]},
    "trestbps": {"label": "Resting Blood Pressure", "unit": "mmHg", "min": 80, "max": 220, "step": 1, "default": 130, "source": "wearable", "type": "number"},
    "chol":     {"label": "Serum Cholesterol", "unit": "mg/dl", "min": 100, "max": 600, "step": 1, "default": 240, "source": "clinician", "type": "number"},
    "fbs":      {"label": "Fasting Blood Sugar > 120", "unit": "", "min": 0, "max": 1, "step": 1, "default": 0, "source": "clinician", "type": "select",
                 "options": [{"value": 0, "label": "No (<=120 mg/dl)"}, {"value": 1, "label": "Yes (>120 mg/dl)"}]},
    "restecg":  {"label": "Resting ECG", "unit": "", "min": 0, "max": 2, "step": 1, "default": 0, "source": "wearable", "type": "select",
                 "options": [{"value": 0, "label": "Normal"}, {"value": 1, "label": "ST-T Abnormality"}, {"value": 2, "label": "LV Hypertrophy"}]},
    "thalach":  {"label": "Max Heart Rate", "unit": "bpm", "min": 60, "max": 220, "step": 1, "default": 150, "source": "wearable", "type": "number"},
    "exang":    {"label": "Exercise-Induced Angina", "unit": "", "min": 0, "max": 1, "step": 1, "default": 0, "source": "clinician", "type": "select",
                 "options": [{"value": 0, "label": "No"}, {"value": 1, "label": "Yes"}]},
    "oldpeak":  {"label": "ST Depression", "unit": "mm", "min": 0.0, "max": 7.0, "step": 0.1, "default": 1.0, "source": "wearable", "type": "number"},
    "slope":    {"label": "ST Slope", "unit": "", "min": 0, "max": 2, "step": 1, "default": 1, "source": "wearable", "type": "select",
                 "options": [{"value": 0, "label": "Upsloping"}, {"value": 1, "label": "Flat"}, {"value": 2, "label": "Downsloping"}]},
    "ca":       {"label": "Major Vessels (fluoroscopy)", "unit": "", "min": 0, "max": 4, "step": 1, "default": 0, "source": "clinician", "type": "number"},
    "thal":     {"label": "Thalassemia", "unit": "", "min": 0, "max": 3, "step": 1, "default": 2, "source": "clinician", "type": "select",
                 "options": [{"value": 0, "label": "Unknown"}, {"value": 1, "label": "Normal"},
                             {"value": 2, "label": "Fixed Defect"}, {"value": 3, "label": "Reversible Defect"}]},
}

# Wearable features (auto-streamed from IoT device)
WEARABLE_FEATURES = ["thalach", "trestbps", "restecg", "oldpeak", "slope"]
# Profile features (set once)
PROFILE_FEATURES = ["age", "sex"]
# Clinician features (entered manually)
CLINICIAN_FEATURES = ["cp", "chol", "fbs", "exang", "ca", "thal"]


# ---------------------------------------------------------------------------
# Model Loader
# ---------------------------------------------------------------------------
class ModelService:
    """Loads and manages the CASNN model for inference."""

    def __init__(self):
        self.model: Optional[CASNN] = None
        self.scaler_mean: Optional[np.ndarray] = None
        self.scaler_scale: Optional[np.ndarray] = None
        self.feature_mask: Optional[np.ndarray] = None
        self.selected_indices: Optional[np.ndarray] = None
        self.selected_features: List[str] = []
        self.device = torch.device(DEVICE)
        self.loaded = False
        self.load_time: Optional[str] = None

        # Prediction history
        self.history: deque = deque(maxlen=100)

        # Latest wearable readings (per device_id)
        self.wearable_buffer: Dict[str, Dict[str, Any]] = {}

    def load(self):
        """Load model checkpoint + feature mask."""
        if not os.path.exists(MODEL_PATH):
            raise FileNotFoundError(
                f"Model checkpoint not found: {MODEL_PATH}\n"
                f"Run model.py first to train and save the model."
            )
        if not os.path.exists(MASK_PATH):
            raise FileNotFoundError(
                f"Feature mask not found: {MASK_PATH}\n"
                f"Run model.py first to generate the feature selection mask."
            )

        # Load feature mask
        self.feature_mask = np.load(MASK_PATH)
        self.selected_indices = np.where(self.feature_mask.astype(bool))[0]
        self.selected_features = [ALL_FEATURES[i] for i in self.selected_indices]
        n_features = len(self.selected_indices)

        print(f"[ModelService] Selected features ({n_features}): {self.selected_features}")

        # Load checkpoint
        ckpt = torch.load(MODEL_PATH, map_location=self.device, weights_only=False)
        self.scaler_mean = ckpt["scaler_mean"]
        self.scaler_scale = ckpt["scaler_scale"]

        # Reconstruct model architecture from checkpoint
        # Infer dimensions from state dict
        sd = ckpt["model_state"]
        hidden_dim = sd["layers.0.fc.weight"].shape[0]
        n_hidden = sum(1 for k in sd if k.startswith("layers.") and k.endswith(".fc.weight"))
        n_classes = sd["out.weight"].shape[0]

        print(f"[ModelService] Architecture: {n_features} -> {hidden_dim}x{n_hidden} -> {n_classes}")

        self.model = CASNN(
            n_features=n_features,
            hidden_dim=hidden_dim,
            n_hidden_layers=n_hidden,
            n_classes=n_classes,
            timesteps=25,
            beta=0.9,
            thr=1.0,
        ).to(self.device)

        self.model.load_state_dict(sd)
        self.model.eval()
        self.loaded = True
        self.load_time = datetime.now().isoformat()
        print(f"[ModelService] Model loaded on {self.device} at {self.load_time}")

    def predict(self, features: Dict[str, float], apply_mlkf: bool = False) -> Dict[str, Any]:
        """
        Run prediction from a dict of {feature_name: value}.
        Returns prediction, confidence, risk level, processing details.
        """
        if not self.loaded:
            raise RuntimeError("Model not loaded")

        # Build full 13-feature vector in dataset order
        x_full = np.zeros(len(ALL_FEATURES), dtype=np.float64)
        for i, fname in enumerate(ALL_FEATURES):
            if fname in features:
                x_full[i] = features[fname]
            else:
                # Use default from metadata
                x_full[i] = FEATURE_META[fname]["default"]

        # Apply feature selection mask
        x_selected = x_full[self.selected_indices]

        # Optionally apply MLKF (for streaming IoT data)
        pipeline_steps = ["feature_selection"]
        if apply_mlkf:
            try:
                x_selected = mlkf_robust_smooth(
                    x_selected.reshape(1, -1),
                    Q_scale=0.01, R_base=0.1, c=2.5
                ).flatten()
                pipeline_steps.append("mlkf_denoise")
            except Exception as e:
                pipeline_steps.append(f"mlkf_skipped: {str(e)}")

        # Scale with training scaler
        x_scaled = (x_selected - self.scaler_mean) / (self.scaler_scale + 1e-8)
        pipeline_steps.append("standard_scaling")

        # Inference
        t0 = time.perf_counter()
        x_tensor = torch.tensor(x_scaled, dtype=torch.float32).unsqueeze(0).to(self.device)

        with torch.no_grad():
            logits = self.model(x_tensor)
            probs = torch.softmax(logits, dim=1).cpu().numpy()[0]

        inference_ms = (time.perf_counter() - t0) * 1000
        pipeline_steps.append("casnn_inference")

        prediction = int(np.argmax(probs))
        confidence = float(probs[prediction])
        risk_score = float(probs[1])  # probability of heart disease

        # Risk categorization
        if risk_score < 0.3:
            risk_level = "low"
        elif risk_score < 0.6:
            risk_level = "moderate"
        elif risk_score < 0.8:
            risk_level = "high"
        else:
            risk_level = "critical"

        result = {
            "prediction": prediction,
            "prediction_label": "Heart Disease Detected" if prediction == 1 else "No Heart Disease",
            "confidence": round(confidence, 4),
            "risk_score": round(risk_score, 4),
            "risk_level": risk_level,
            "probabilities": {"no_disease": round(float(probs[0]), 4), "disease": round(float(probs[1]), 4)},
            "inference_time_ms": round(inference_ms, 2),
            "pipeline": pipeline_steps,
            "features_used": {self.selected_features[i]: float(x_selected[i]) for i in range(len(self.selected_features))},
            "timestamp": datetime.now().isoformat(),
        }

        # Store in history
        self.history.appendleft(result)

        return result

    def update_wearable(self, device_id: str, readings: Dict[str, float]) -> Dict[str, Any]:
        """
        Buffer incoming wearable readings. Returns current buffer state.
        """
        if device_id not in self.wearable_buffer:
            self.wearable_buffer[device_id] = {
                "device_id": device_id,
                "last_update": None,
                "readings": {},
                "history": [],
            }

        buf = self.wearable_buffer[device_id]
        buf["readings"].update(readings)
        buf["last_update"] = datetime.now().isoformat()

        # Keep last 60 readings for charting
        buf["history"].append({
            "timestamp": buf["last_update"],
            **readings,
        })
        if len(buf["history"]) > 60:
            buf["history"] = buf["history"][-60:]

        return {
            "device_id": device_id,
            "buffered_features": list(buf["readings"].keys()),
            "last_update": buf["last_update"],
            "readings_count": len(buf["history"]),
        }


# ---------------------------------------------------------------------------
# FastAPI App
# ---------------------------------------------------------------------------
app = FastAPI(
    title="CardioSentinel",
    description="IoT Patient Heart Disease Monitoring Platform — CASNN-powered predictions",
    version="1.0.0",
)

service = ModelService()


@app.on_event("startup")
async def startup():
    try:
        service.load()
    except FileNotFoundError as e:
        print(f"\n[WARNING] {e}")
        print("The server will start but predictions will fail until the model is trained.\n")


# ---------------------------------------------------------------------------
# API Schemas
# ---------------------------------------------------------------------------
class PredictRequest(BaseModel):
    age: float = Field(55, ge=20, le=100)
    sex: float = Field(1, ge=0, le=1)
    cp: float = Field(0, ge=0, le=3)
    trestbps: float = Field(130, ge=80, le=220)
    chol: float = Field(240, ge=100, le=600)
    fbs: float = Field(0, ge=0, le=1)
    restecg: float = Field(0, ge=0, le=2)
    thalach: float = Field(150, ge=60, le=220)
    exang: float = Field(0, ge=0, le=1)
    oldpeak: float = Field(1.0, ge=0.0, le=7.0)
    slope: float = Field(1, ge=0, le=2)
    ca: float = Field(0, ge=0, le=4)
    thal: float = Field(2, ge=0, le=3)
    apply_mlkf: bool = Field(False, description="Apply MLKF denoising to wearable features")


class WearableRequest(BaseModel):
    device_id: str = Field("wearable-001", description="Unique device identifier")
    thalach: Optional[float] = Field(None, description="Heart rate (bpm)")
    trestbps: Optional[float] = Field(None, description="Blood pressure (mmHg)")
    restecg: Optional[float] = Field(None, description="ECG reading (0-2)")
    oldpeak: Optional[float] = Field(None, description="ST depression (mm)")
    slope: Optional[float] = Field(None, description="ST slope (0-2)")
    spo2: Optional[float] = Field(None, description="Blood oxygen % (informational)")


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.get("/", response_class=HTMLResponse)
async def dashboard():
    """Serve the monitoring dashboard."""
    template_path = Path(__file__).parent / "templates" / "index.html"
    if not template_path.exists():
        return HTMLResponse("<h1>Dashboard not found</h1><p>templates/index.html missing</p>", status_code=404)
    return HTMLResponse(template_path.read_text(encoding="utf-8"))


@app.get("/api/status")
async def status():
    """Server and model status."""
    return {
        "status": "online",
        "model_loaded": service.loaded,
        "model_path": MODEL_PATH,
        "device": str(service.device),
        "selected_features": service.selected_features,
        "n_features": len(service.selected_features),
        "load_time": service.load_time,
        "predictions_made": len(service.history),
        "active_devices": list(service.wearable_buffer.keys()),
        "feature_metadata": FEATURE_META,
    }


@app.post("/api/predict")
async def predict(req: PredictRequest):
    """Run heart disease prediction with all features."""
    if not service.loaded:
        raise HTTPException(503, "Model not loaded. Train the model first with model.py")

    features = {
        "age": req.age, "sex": req.sex, "cp": req.cp,
        "trestbps": req.trestbps, "chol": req.chol, "fbs": req.fbs,
        "restecg": req.restecg, "thalach": req.thalach, "exang": req.exang,
        "oldpeak": req.oldpeak, "slope": req.slope, "ca": req.ca, "thal": req.thal,
    }
    result = service.predict(features, apply_mlkf=req.apply_mlkf)
    return result


@app.post("/api/wearable")
async def wearable_stream(req: WearableRequest):
    """Accept wearable device data stream."""
    readings = {}
    if req.thalach is not None:
        readings["thalach"] = req.thalach
    if req.trestbps is not None:
        readings["trestbps"] = req.trestbps
    if req.restecg is not None:
        readings["restecg"] = req.restecg
    if req.oldpeak is not None:
        readings["oldpeak"] = req.oldpeak
    if req.slope is not None:
        readings["slope"] = req.slope

    if not readings:
        raise HTTPException(400, "No wearable readings provided")

    buf_status = service.update_wearable(req.device_id, readings)
    return {
        "status": "received",
        **buf_status,
    }


@app.get("/api/wearable/{device_id}")
async def get_wearable_data(device_id: str):
    """Get buffered wearable data for a device."""
    if device_id not in service.wearable_buffer:
        raise HTTPException(404, f"Device {device_id} not found")
    return service.wearable_buffer[device_id]


@app.get("/api/history")
async def get_history(limit: int = 20):
    """Get recent prediction history."""
    return {"predictions": list(service.history)[:limit]}


@app.get("/api/features")
async def get_features():
    """Get feature metadata for the frontend form."""
    return {
        "all_features": ALL_FEATURES,
        "selected_features": service.selected_features,
        "wearable_features": WEARABLE_FEATURES,
        "clinician_features": CLINICIAN_FEATURES,
        "profile_features": PROFILE_FEATURES,
        "metadata": FEATURE_META,
    }


# ---------------------------------------------------------------------------
# Run
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    print(f"\n  CardioSentinel — IoT Patient Monitoring Platform")
    print(f"  Dashboard:  http://localhost:{port}")
    print(f"  API Docs:   http://localhost:{port}/docs")
    print(f"  Model:      {MODEL_PATH}")
    print(f"  Device:     {DEVICE}\n")
    uvicorn.run(app, host="0.0.0.0", port=port)
