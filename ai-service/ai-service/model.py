import argparse
import time
import random
from dataclasses import dataclass
from typing import Tuple, Dict, List, Optional

import numpy as np
import pandas as pd
try:
    from pykalman import KalmanFilter
except ImportError:
    KalmanFilter = None  # MLKF disabled if pykalman not installed

from sklearn.model_selection import train_test_split, StratifiedKFold
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import accuracy_score, classification_report, roc_auc_score

import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader

try:
    import optuna
except Exception:
    optuna = None


# ----------------------------
# Reproducibility
# ----------------------------
def set_seed(seed: int = 42) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)


# ----------------------------
# Step 0: Load & Clean
# ----------------------------
def _binarize_target_if_needed(df: pd.DataFrame) -> pd.DataFrame:
    if "target" not in df.columns:
        raise ValueError("Expected a 'target' column.")
    # If target has values > 1, map 0 -> 0 and 1..4 -> 1
    if df["target"].max() > 1:
        df["target"] = (df["target"] > 0).astype(int)
    return df


def _harmonize_uci_encoding(df: pd.DataFrame) -> pd.DataFrame:
    """
    FIX: Harmonize UCI raw encoding (1-indexed) to Kaggle encoding (0-indexed).
    UCI uses: cp 1-4, slope 1-3, thal 3/6/7
    Kaggle uses: cp 0-3, slope 0-2, thal 0/1/2/3 (where 0=NaN, 1=normal, 2=fixed, 3=reversible)
    
    Detect which encoding is present and convert to Kaggle-style.
    """
    # cp: if min >= 1 and max >= 4, it's UCI encoding (1-4) -> subtract 1
    if "cp" in df.columns and df["cp"].min() >= 1 and df["cp"].max() >= 4:
        df["cp"] = df["cp"] - 1

    # slope: if min >= 1 and max >= 3, it's UCI encoding (1-3) -> subtract 1
    if "slope" in df.columns and df["slope"].min() >= 1 and df["slope"].max() >= 3:
        df["slope"] = df["slope"] - 1

    # thal: UCI uses 3=normal, 6=fixed, 7=reversible -> map to 1,2,3
    if "thal" in df.columns and df["thal"].max() >= 6:
        thal_map = {3.0: 1, 6.0: 2, 7.0: 3, 3: 1, 6: 2, 7: 3}
        df["thal"] = df["thal"].map(thal_map).fillna(0).astype(int)

    return df


def load_clean(csv_path: str) -> pd.DataFrame:
    df = pd.read_csv(csv_path)
    df = df.drop_duplicates()
    df = df.fillna(df.mean(numeric_only=True))
    df = _harmonize_uci_encoding(df)   # FIX: harmonize before binarization
    df = _binarize_target_if_needed(df)
    return df


def load_and_merge(csv1: str, csv2: Optional[str]) -> pd.DataFrame:
    df1 = load_clean(csv1)
    if not csv2:
        return df1
    df2 = load_clean(csv2)
    # align columns
    common = [c for c in df1.columns if c in df2.columns]
    if "target" not in common:
        raise ValueError("Both datasets must have a 'target' column.")
    df1 = df1[common]
    df2 = df2[common]
    df = pd.concat([df1, df2], ignore_index=True)
    df = df.drop_duplicates()   # FIX: also dedup AFTER merge to remove cross-dataset duplicates
    print(f"Merged: {len(df1)} + {len(df2)} -> {len(df)} unique rows")
    return df


# ----------------------------
# Step 1: MLKF (robust-ish Gaussian+Laplace mixture behavior)
# NOTE: useful for real IoT time-series; for static datasets use with care.
# ----------------------------
def mlkf_robust_smooth(
    X: np.ndarray,
    Q_scale: float = 0.01,
    R_base: float = 0.1,
    c: float = 2.5,
) -> np.ndarray:
    if KalmanFilter is None:
        raise RuntimeError("pykalman is required for MLKF. Install: pip install pykalman")
    n, d = X.shape
    A = np.eye(d)
    H = np.eye(d)
    Q = np.eye(d) * Q_scale
    R = np.eye(d) * R_base

    kf = KalmanFilter(
        transition_matrices=A,
        observation_matrices=H,
        transition_covariance=Q,
        observation_covariance=R,
        initial_state_mean=X[0],
        initial_state_covariance=np.eye(d),
    )

    filt_means, _ = kf.filter(X)
    resid = X - filt_means

    med = np.median(resid, axis=0)
    mad = np.median(np.abs(resid - med), axis=0) + 1e-8
    z = np.abs(resid - med) / (1.4826 * mad)

    weights = 1.0 / np.maximum(1.0, z / c)

    R_t = np.zeros((n, d, d), dtype=float)
    for t in range(n):
        diag = R_base / (weights[t] ** 2 + 1e-8)
        R_t[t] = np.diag(diag)

    kf2 = KalmanFilter(
        transition_matrices=A,
        observation_matrices=H,
        transition_covariance=Q,
        observation_covariance=R_t,
        initial_state_mean=X[0],
        initial_state_covariance=np.eye(d),
    )

    smooth_means, _ = kf2.smooth(X)
    return smooth_means


# ----------------------------
# Step 2A: Add descriptors
# ----------------------------
def add_descriptors(X: np.ndarray, mu: Optional[np.ndarray] = None) -> Tuple[np.ndarray, List[str]]:
    eps = 1e-12

    energy = np.sum(X ** 2, axis=1, keepdims=True)
    contrast = np.var(X, axis=1, keepdims=True)

    P = np.abs(X)
    P = P / (np.sum(P, axis=1, keepdims=True) + eps)
    entropy = -np.sum(P * np.log(P + eps), axis=1, keepdims=True)

    if mu is None:
        mu = np.mean(X, axis=0, keepdims=True)
    Xc = X - np.mean(X, axis=1, keepdims=True)
    muc = mu - np.mean(mu)
    corr = (np.sum(Xc * muc, axis=1, keepdims=True) /
            (np.linalg.norm(Xc, axis=1, keepdims=True) * np.linalg.norm(muc) + eps))

    X2 = np.hstack([X, energy, contrast, entropy, corr])
    new_names = ["energy", "contrast", "entropy", "corr_proxy"]
    return X2, new_names


# ----------------------------
# Step 2B: HMROOA Feature Selection (wrapper)
# FIX: use stable "cost" proxy instead of noisy runtime
# fitness = accuracy - lambda * (k / D)
# ----------------------------
@dataclass
class HMROOAConfig:
    pop_size: int = 20
    iters: int = 40
    min_features: int = 5          # FIX: allow smaller subsets
    max_features: int = 0
    exploit_rate: float = 0.6
    mutation_rate: float = 0.10
    seed: int = 42
    lambda_feat: float = 0.02      # penalty for using too many features


def _mask_to_indices(mask: np.ndarray) -> np.ndarray:
    return np.where(mask.astype(bool))[0]


def _evaluate_mask(
    X_train: np.ndarray, y_train: np.ndarray,
    X_val: np.ndarray, y_val: np.ndarray,
    mask: np.ndarray,
    lambda_feat: float,
) -> Tuple[float, float, float]:
    """
    Returns (fitness, acc, elapsed_seconds).
    FIX: uses 5-fold stratified CV on combined train+val for robust accuracy,
    instead of evaluating on a single small val fold.
    """
    idx = _mask_to_indices(mask)
    if idx.size == 0:
        return -1e9, 0.0, 1e9

    from sklearn.linear_model import LogisticRegression

    t0 = time.perf_counter()

    # Combine train+val for CV-based evaluation
    X_all = np.vstack([X_train, X_val])
    y_all = np.concatenate([y_train, y_val])
    X_sub = X_all[:, idx]

    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    fold_accs = []
    for tr_idx, va_idx in skf.split(X_sub, y_all):
        scaler = StandardScaler()
        Xtr = scaler.fit_transform(X_sub[tr_idx])
        Xva = scaler.transform(X_sub[va_idx])
        clf = LogisticRegression(max_iter=3000, class_weight="balanced")
        clf.fit(Xtr, y_all[tr_idx])
        pred = clf.predict(Xva)
        fold_accs.append(accuracy_score(y_all[va_idx], pred))

    acc = float(np.mean(fold_accs))
    elapsed = time.perf_counter() - t0

    d_total = mask.size
    k = idx.size
    fitness = acc - lambda_feat * (k / d_total)

    return float(fitness), float(acc), float(elapsed)


def hmrooa_select_features(
    X_train: np.ndarray, y_train: np.ndarray,
    X_val: np.ndarray, y_val: np.ndarray,
    cfg: HMROOAConfig,
) -> Tuple[np.ndarray, Dict]:
    set_seed(cfg.seed)
    d = X_train.shape[1]
    max_k = d if cfg.max_features <= 0 else min(cfg.max_features, d)

    def random_mask() -> np.ndarray:
        k = random.randint(cfg.min_features, max_k)
        idx = np.random.choice(d, size=k, replace=False)
        m = np.zeros(d, dtype=int)
        m[idx] = 1
        return m

    pop = [random_mask() for _ in range(cfg.pop_size)]
    scores = [_evaluate_mask(X_train, y_train, X_val, y_val, m, cfg.lambda_feat) for m in pop]
    fitnesses = np.array([s[0] for s in scores])

    best_i = int(np.argmax(fitnesses))
    best = pop[best_i].copy()
    best_fit, best_acc, best_time = scores[best_i]

    history = []
    for it in range(cfg.iters):
        new_pop = []
        for i in range(cfg.pop_size):
            m = pop[i].copy()

            if random.random() < cfg.exploit_rate:
                flip = np.random.choice(d, size=max(1, int(cfg.mutation_rate * d)), replace=False)
                for j in flip:
                    if random.random() < 0.7:
                        m[j] = best[j]
                    else:
                        m[j] = 1 - m[j]
            else:
                flip = np.random.choice(d, size=max(1, int(2 * cfg.mutation_rate * d)), replace=False)
                m[flip] = 1 - m[flip]

            # enforce min/max features
            idx = _mask_to_indices(m)
            if idx.size < cfg.min_features:
                add = np.random.choice(np.where(m == 0)[0], size=cfg.min_features - idx.size, replace=False)
                m[add] = 1
            idx = _mask_to_indices(m)
            if idx.size > max_k:
                drop = np.random.choice(idx, size=idx.size - max_k, replace=False)
                m[drop] = 0

            new_pop.append(m)

        pop = new_pop
        scores = [_evaluate_mask(X_train, y_train, X_val, y_val, m, cfg.lambda_feat) for m in pop]
        fitnesses = np.array([s[0] for s in scores])

        best_i = int(np.argmax(fitnesses))
        if scores[best_i][0] > best_fit:
            best = pop[best_i].copy()
            best_fit, best_acc, best_time = scores[best_i]

        history.append({
            "iter": it + 1,
            "best_fitness": float(best_fit),
            "best_acc": float(best_acc),
            "best_time": float(best_time),
            "n_features": int(_mask_to_indices(best).size),
        })

    meta = {
        "best_fitness": float(best_fit),
        "best_acc": float(best_acc),
        "best_time": float(best_time),
        "history": history,
    }
    return best, meta


# ============================
# Step 3: CASNN (training)
# FIXES:
#  - stable encoding (sigmoid mapping, not per-sample min/max)
#  - class-weighted loss
# ============================
class TabDataset(Dataset):
    def __init__(self, X: np.ndarray, y: np.ndarray):
        self.X = torch.tensor(X, dtype=torch.float32)
        self.y = torch.tensor(y, dtype=torch.long)

    def __len__(self):
        return self.X.shape[0]

    def __getitem__(self, i: int):
        return self.X[i], self.y[i]


class SurrogateSpike(torch.autograd.Function):
    @staticmethod
    def forward(ctx, x, thr):
        out = (x > thr).float()
        ctx.save_for_backward(x, thr)
        return out

    @staticmethod
    def backward(ctx, grad_output):
        x, thr = ctx.saved_tensors
        s = torch.sigmoid(10.0 * (x - thr))
        grad = s * (1 - s) * 10.0
        return grad_output * grad, None


class LIFLayer(nn.Module):
    def __init__(self, in_dim: int, out_dim: int, beta: float = 0.9, thr: float = 1.0):
        super().__init__()
        self.fc = nn.Linear(in_dim, out_dim)
        self.beta = beta
        self.thr = thr

    def forward(self, x_t: torch.Tensor, mem: torch.Tensor):
        cur = self.fc(x_t)
        mem = self.beta * mem + cur
        spk = SurrogateSpike.apply(mem, torch.tensor(self.thr, device=mem.device))
        mem = mem * (1.0 - spk)
        return spk, mem


class CASNN(nn.Module):
    def __init__(
        self,
        n_features: int,
        hidden_dim: int = 64,
        n_hidden_layers: int = 2,    # FIX: 2 layers sufficient for ~300-600 samples
        n_classes: int = 2,
        timesteps: int = 30,
        beta: float = 0.9,
        thr: float = 1.0,
    ):
        super().__init__()
        self.timesteps = timesteps

        self.attn = nn.Sequential(
            nn.Linear(n_features, n_features),
            nn.ReLU(),
            nn.Linear(n_features, n_features),
            nn.Sigmoid(),
        )

        self.layers = nn.ModuleList()
        self.layers.append(LIFLayer(n_features, hidden_dim, beta=beta, thr=thr))
        for _ in range(n_hidden_layers - 1):
            self.layers.append(LIFLayer(hidden_dim, hidden_dim, beta=beta, thr=thr))

        self.out = nn.Linear(hidden_dim, n_classes)

    def rate_encode(self, x: torch.Tensor) -> torch.Tensor:
        # Map standardized features -> firing probability via sigmoid
        p = torch.sigmoid(x)  # (B,F) in (0,1)
        B, F = p.shape
        spikes = []
        if self.training:
            # Stochastic Bernoulli encoding during training (acts as regularization)
            for _ in range(self.timesteps):
                spikes.append((torch.rand(B, F, device=x.device) < p).float())
        else:
            # FIX: deterministic encoding at eval time — use probability directly
            # This eliminates eval-time variance that can flip predictions
            for _ in range(self.timesteps):
                spikes.append(p)
        return torch.stack(spikes, dim=0)  # (T,B,F)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        a = self.attn(x)
        s = self.rate_encode(x)
        s = s * a.unsqueeze(0)

        B = x.shape[0]
        device = x.device
        mems = [torch.zeros(B, layer.fc.out_features, device=device) for layer in self.layers]

        spk_sum = None
        for t in range(self.timesteps):
            h = s[t]
            for li, layer in enumerate(self.layers):
                spk, mems[li] = layer(h, mems[li])
                h = spk
            spk_sum = h if spk_sum is None else (spk_sum + h)

        rate = spk_sum / float(self.timesteps)
        return self.out(rate)


def _eval_casnn(model: nn.Module, dl: DataLoader, device: torch.device) -> Tuple[float, float]:
    model.eval()
    all_prob, all_pred, all_true = [], [], []
    with torch.no_grad():
        for xb, yb in dl:
            xb = xb.to(device)
            logits = model(xb)
            prob = torch.softmax(logits, dim=1)[:, 1].cpu().numpy()
            pred = torch.argmax(logits, dim=1).cpu().numpy()
            all_prob.append(prob)
            all_pred.append(pred)
            all_true.append(yb.numpy())

    prob = np.concatenate(all_prob)
    pred = np.concatenate(all_pred)
    true = np.concatenate(all_true)

    acc = accuracy_score(true, pred)
    auc = roc_auc_score(true, prob)
    return float(acc), float(auc)


def _train_casnn(
    X_train: np.ndarray, y_train: np.ndarray,
    X_val: Optional[np.ndarray], y_val: Optional[np.ndarray],
    lr: float, batch: int, epochs: int,
    hidden: int, timesteps: int, beta: float, thr: float,
    device: str, seed: int,
    early_stop: int, patience: int, metric: str,
    trial: Optional["optuna.Trial"] = None,
) -> Tuple[nn.Module, Dict]:
    set_seed(seed)
    device = torch.device(device)

    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train)
    if X_val is not None:
        X_val = scaler.transform(X_val)
    dl_tr = DataLoader(TabDataset(X_train, y_train), batch_size=batch, shuffle=True)
    dl_va = None
    if X_val is not None and y_val is not None:
        dl_va = DataLoader(TabDataset(X_val, y_val), batch_size=batch, shuffle=False)

    model = CASNN(
        n_features=X_train.shape[1],
        hidden_dim=hidden,
        n_hidden_layers=2,     # FIX: was hardcoded 5, too deep for small data
        timesteps=timesteps,
        beta=beta,
        thr=thr
    ).to(device)

    # FIX: class weights for imbalance
    counts = np.bincount(y_train, minlength=2).astype(np.float32)
    weights = (counts.sum() / (counts + 1e-6))
    weights = weights / weights.mean()
    w = torch.tensor(weights, dtype=torch.float32, device=device)

    opt = torch.optim.Adam(model.parameters(), lr=lr)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs, eta_min=lr * 0.01)
    loss_fn = nn.CrossEntropyLoss(weight=w)

    best_metric = -1e9
    best_state = None
    best_epoch = 0
    bad_epochs = 0

    for ep in range(1, epochs + 1):
        model.train()
        total = 0.0
        for xb, yb in dl_tr:
            xb, yb = xb.to(device), yb.to(device)
            opt.zero_grad(set_to_none=True)
            logits = model(xb)
            loss = loss_fn(logits, yb)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)  # FIX: gradient clipping
            opt.step()
            total += float(loss.item()) * xb.size(0)

        scheduler.step()  # FIX: cosine LR decay

        if dl_va is not None:
            acc, auc = _eval_casnn(model, dl_va, device)
            cur_metric = acc if metric == "acc" else auc
            if cur_metric > best_metric + 1e-6:
                best_metric = cur_metric
                best_state = {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
                best_epoch = ep
                bad_epochs = 0
            else:
                bad_epochs += 1

            if trial is not None:
                trial.report(cur_metric, step=ep)
                if trial.should_prune():
                    raise optuna.TrialPruned()

            if (ep % 10 == 0) or (ep == 1) or (ep == epochs):
                print(f"Epoch {ep:3d}/{epochs} | train loss: {total/len(dl_tr.dataset):.4f} | "
                      f"val acc: {acc:.4f} | val auc: {auc:.4f}")

            if early_stop == 1 and bad_epochs >= patience:
                print(f"Early stopping at epoch {ep} (best epoch {best_epoch})")
                break
        else:
            if ep % 10 == 0 or ep == 1 or ep == epochs:
                print(f"Epoch {ep:3d}/{epochs} | train loss: {total/len(dl_tr.dataset):.4f}")

    if best_state is not None:
        model.load_state_dict(best_state)

    return model, {
        "best_epoch": int(best_epoch),
        "best_val_metric": float(best_metric) if best_state is not None else None,
        "scaler_mean": scaler.mean_,
        "scaler_scale": scaler.scale_,
        "scaler": scaler,          # FIX: return scaler object for test-time use
    }


def train_eval_casnn(
    X_train: np.ndarray, y_train: np.ndarray,
    X_test: np.ndarray, y_test: np.ndarray,
    X_val: Optional[np.ndarray], y_val: Optional[np.ndarray],
    lr: float, batch: int, epochs: int,
    hidden: int, timesteps: int, beta: float, thr: float,
    device: str, seed: int,
    early_stop: int, patience: int, metric: str,
) -> Dict:
    model, meta = _train_casnn(
        X_train, y_train,
        X_val, y_val,
        lr, batch, epochs,
        hidden, timesteps, beta, thr,
        device, seed, early_stop, patience, metric,
    )

    # FIX (CRITICAL): scale test data with the same scaler used during training
    train_scaler = meta["scaler"]
    X_test_scaled = train_scaler.transform(X_test)

    device_t = torch.device(device)
    dl_te = DataLoader(TabDataset(X_test_scaled, y_test), batch_size=batch, shuffle=False)
    acc, auc = _eval_casnn(model, dl_te, device_t)

    print("\n=== CASNN TEST RESULTS ===")
    print("Accuracy:", acc)
    print("AUC:", auc)

    # For report: compute classification report from test set (already scaled in dl_te)
    model.eval()
    all_pred, all_true = [], []
    with torch.no_grad():
        for xb, yb in dl_te:
            xb = xb.to(device_t)
            logits = model(xb)
            pred = torch.argmax(logits, dim=1).cpu().numpy()
            all_pred.append(pred)
            all_true.append(yb.numpy())
    pred = np.concatenate(all_pred)
    true = np.concatenate(all_true)
    print("\nclassification report:")
    print(classification_report(true, pred))

    torch.save(
        {
            "model_state": model.state_dict(),
            "scaler_mean": meta["scaler_mean"],
            "scaler_scale": meta["scaler_scale"],
        },
        "casnn_selected_features.pt"
    )
    print("Saved: casnn_selected_features.pt")
    return {
        "test_acc": acc,
        "test_auc": auc,
        "best_epoch": int(meta["best_epoch"]),
        "best_val_metric": float(meta["best_val_metric"]) if meta["best_val_metric"] is not None else None,
    }


# ----------------------------
# Baselines: simple models on same split for comparison
# ----------------------------
def run_baselines(
    X_train: np.ndarray, y_train: np.ndarray,
    X_val: np.ndarray, y_val: np.ndarray,
    X_test: np.ndarray, y_test: np.ndarray,
    feature_names: List[str],
) -> Dict:
    """
    Run LogisticRegression and (optionally) XGBoost on the same selected features
    and train/val/test split. Trains on train+val, evaluates on test.
    Provides a ground-truth comparison for CASNN.
    """
    from sklearn.linear_model import LogisticRegression

    X_tr_all = np.vstack([X_train, X_val])
    y_tr_all = np.concatenate([y_train, y_val])

    scaler = StandardScaler()
    X_tr_s = scaler.fit_transform(X_tr_all)
    X_te_s = scaler.transform(X_test)

    results = {}

    # --- Logistic Regression ---
    lr = LogisticRegression(max_iter=3000, class_weight="balanced")
    lr.fit(X_tr_s, y_tr_all)
    lr_pred = lr.predict(X_te_s)
    lr_prob = lr.predict_proba(X_te_s)[:, 1]
    lr_acc = accuracy_score(y_test, lr_pred)
    lr_auc = roc_auc_score(y_test, lr_prob)
    results["LogisticRegression"] = {"acc": lr_acc, "auc": lr_auc}

    print("\n=== BASELINE: LogisticRegression ===")
    print(f"Test Accuracy: {lr_acc:.4f}")
    print(f"Test AUC:      {lr_auc:.4f}")
    print(classification_report(y_test, lr_pred))

    # --- XGBoost (if installed) ---
    try:
        from xgboost import XGBClassifier
        xgb = XGBClassifier(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.05,
            use_label_encoder=False,
            eval_metric="logloss",
            random_state=42,
        )
        xgb.fit(X_tr_s, y_tr_all)
        xgb_pred = xgb.predict(X_te_s)
        xgb_prob = xgb.predict_proba(X_te_s)[:, 1]
        xgb_acc = accuracy_score(y_test, xgb_pred)
        xgb_auc = roc_auc_score(y_test, xgb_prob)
        results["XGBoost"] = {"acc": xgb_acc, "auc": xgb_auc}

        print("\n=== BASELINE: XGBoost ===")
        print(f"Test Accuracy: {xgb_acc:.4f}")
        print(f"Test AUC:      {xgb_auc:.4f}")
        print(classification_report(y_test, xgb_pred))
    except ImportError:
        print("\n(XGBoost not installed, skipping baseline. pip install xgboost)")

    # --- sklearn MLP ---
    from sklearn.neural_network import MLPClassifier
    mlp = MLPClassifier(
        hidden_layer_sizes=(64, 32),
        max_iter=500,
        early_stopping=True,
        validation_fraction=0.2,
        random_state=42,
    )
    mlp.fit(X_tr_s, y_tr_all)
    mlp_pred = mlp.predict(X_te_s)
    mlp_prob = mlp.predict_proba(X_te_s)[:, 1]
    mlp_acc = accuracy_score(y_test, mlp_pred)
    mlp_auc = roc_auc_score(y_test, mlp_prob)
    results["MLP"] = {"acc": mlp_acc, "auc": mlp_auc}

    print("\n=== BASELINE: MLP (sklearn) ===")
    print(f"Test Accuracy: {mlp_acc:.4f}")
    print(f"Test AUC:      {mlp_auc:.4f}")
    print(classification_report(y_test, mlp_pred))

    # Summary table
    print("\n=== BASELINE SUMMARY ===")
    print(f"{'Model':<25} {'Accuracy':>10} {'AUC':>10}")
    print("-" * 47)
    for name, m in results.items():
        print(f"{name:<25} {m['acc']:>10.4f} {m['auc']:>10.4f}")

    return results


# ----------------------------
# Main
# ----------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", type=str, default="data/heart.csv")
    ap.add_argument("--csv2", type=str, default="")
    ap.add_argument("--seed", type=int, default=42)

    # FIX: make MLKF optional for static training
    ap.add_argument("--use_mlkf", type=int, default=0)         # 0 recommended for static dataset
    ap.add_argument("--use_descriptors", type=int, default=1)  # keep paper-ish descriptors

    # MLKF params
    ap.add_argument("--Q", type=float, default=0.01)
    ap.add_argument("--R", type=float, default=0.1)
    ap.add_argument("--c", type=float, default=2.5)

    # HMROOA params
    ap.add_argument("--hm_pop", type=int, default=20)           # FIX: smaller pop, CV is 5x costlier
    ap.add_argument("--hm_iters", type=int, default=40)         # FIX: fewer iters, CV reduces overfitting
    ap.add_argument("--min_feat", type=int, default=5)          # FIX: allow smaller subsets
    ap.add_argument("--max_feat", type=int, default=0)
    ap.add_argument("--lambda_feat", type=float, default=0.02)  # penalty strength

    # outputs
    ap.add_argument("--out_selected_csv", type=str, default="selected_features_dataset.csv")
    ap.add_argument("--out_mask_npy", type=str, default="selected_mask.npy")

    # CASNN training
    ap.add_argument("--train_casnn", type=int, default=1)
    ap.add_argument("--device", type=str, default="cuda")      # use gpu if available
    ap.add_argument("--lr", type=float, default=0.001)         # FIX: more stable for SNN
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--epochs", type=int, default=200)         # more training
    ap.add_argument("--hidden", type=int, default=64)
    ap.add_argument("--timesteps", type=int, default=30)
    ap.add_argument("--beta", type=float, default=0.9)
    ap.add_argument("--thr", type=float, default=1.0)
    ap.add_argument("--early_stop", type=int, default=1)
    ap.add_argument("--patience", type=int, default=25)
    ap.add_argument("--metric", type=str, default="auc")      # acc or auc
    ap.add_argument("--tune", type=int, default=1)
    ap.add_argument("--optuna", type=int, default=0)
    ap.add_argument("--optuna_trials", type=int, default=40)
    ap.add_argument("--optuna_prune", type=int, default=1)
    ap.add_argument("--optuna_storage", type=str, default="sqlite:///optuna_study.db")
    ap.add_argument("--optuna_study", type=str, default="casnn")
    ap.add_argument("--optuna_resume", type=int, default=1)
    ap.add_argument("--baselines", type=int, default=1)        # run LR/XGB/MLP baselines for comparison

    args = ap.parse_args()
    set_seed(args.seed)

    df = load_and_merge(args.csv, args.csv2 if args.csv2 else None)

    feature_cols = [c for c in df.columns if c != "target"]
    X = df[feature_cols].values.astype(float)
    y = df["target"].values.astype(int)

    # Diagnostics
    print(f"\n=== DATA SUMMARY ===")
    print(f"Total samples: {len(df)}, Features: {len(feature_cols)}")
    print(f"Class distribution: {dict(zip(*np.unique(y, return_counts=True)))}")

    # Split (train/val/test)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, random_state=args.seed, stratify=y
    )
    X_train, X_val, y_train, y_val = train_test_split(
        X_train, y_train, test_size=0.25, random_state=args.seed, stratify=y_train
    )

    print(f"Train: {X_train.shape[0]}  Val: {X_val.shape[0]}  Test: {X_test.shape[0]}")
    print(f"Train classes: {dict(zip(*np.unique(y_train, return_counts=True)))}")
    print(f"Val   classes: {dict(zip(*np.unique(y_val, return_counts=True)))}")
    print(f"Test  classes: {dict(zip(*np.unique(y_test, return_counts=True)))}")

    # Step 1: MLKF (optional)
    def maybe_mlkf(Z: np.ndarray) -> np.ndarray:
        if args.use_mlkf == 1:
            return mlkf_robust_smooth(Z, Q_scale=args.Q, R_base=args.R, c=args.c)
        return Z

    X_train_f = maybe_mlkf(X_train)
    X_val_f = maybe_mlkf(X_val)
    X_test_f = maybe_mlkf(X_test)

    # Step 2A: descriptors (optional)
    new_names = []
    desc_mu = None
    if args.use_descriptors == 1:
        desc_mu = np.mean(X_train_f, axis=0, keepdims=True)
        X_train_d, new_names = add_descriptors(X_train_f, mu=desc_mu)
        X_val_d, _ = add_descriptors(X_val_f, mu=desc_mu)
        X_test_d, _ = add_descriptors(X_test_f, mu=desc_mu)
        all_feature_names = feature_cols + new_names
    else:
        X_train_d, X_val_d, X_test_d = X_train_f, X_val_f, X_test_f
        all_feature_names = feature_cols

    # Step 2B: HMROOA selection
    cfg = HMROOAConfig(
        pop_size=args.hm_pop,
        iters=args.hm_iters,
        min_features=args.min_feat,
        max_features=args.max_feat,
        seed=args.seed,
        lambda_feat=args.lambda_feat,
    )
    best_mask, meta = hmrooa_select_features(X_train_d, y_train, X_val_d, y_val, cfg)
    idx = _mask_to_indices(best_mask)

    print("\n=== FEATURE SELECTION DONE (HMROOA) ===")
    print("Selected count:", idx.size)
    print("Selected indices:", idx.tolist())
    print("Selected names:", [all_feature_names[i] for i in idx])
    print(f"Best val accuracy: {meta['best_acc']:.4f}")
    print(f"(log) best eval time (sec): {meta['best_time']:.6f}")
    print(f"Fitness (acc - penalty): {meta['best_fitness']:.4f}")

    np.save(args.out_mask_npy, best_mask)

    # Save selected dataset CSV (full data transformed the same way)
    X_all = X
    X_all_f = maybe_mlkf(X_all)
    if args.use_descriptors == 1:
        if desc_mu is None:
            desc_mu = np.mean(X_train_f, axis=0, keepdims=True)
        X_all_d, _ = add_descriptors(X_all_f, mu=desc_mu)
    else:
        X_all_d = X_all_f

    selected_df = pd.DataFrame(X_all_d[:, idx], columns=[all_feature_names[i] for i in idx])
    selected_df["target"] = y
    selected_df.to_csv(args.out_selected_csv, index=False)

    print("\nSaved:")
    print(" - mask:", args.out_mask_npy)
    print(" - selected dataset:", args.out_selected_csv)

    # Step 3: Train CASNN on selected features (train+val -> test)
    if args.train_casnn == 1:
        Xtr_sel = X_train_d[:, idx]
        Xva_sel = X_val_d[:, idx]
        Xte_sel = X_test_d[:, idx]

        if args.optuna == 1:
            if optuna is None:
                raise RuntimeError("Optuna not installed. Run: pip install optuna")

            def objective(trial: "optuna.Trial") -> float:
                lr = trial.suggest_float("lr", 1e-4, 5e-3, log=True)
                timesteps = trial.suggest_int("timesteps", 10, 60)
                hidden = trial.suggest_int("hidden", 32, 128, step=16)
                thr = trial.suggest_float("thr", 0.6, 1.2)
                beta = trial.suggest_float("beta", 0.8, 0.99)
                batch = trial.suggest_categorical("batch", [16, 32, 64])

                model, meta = _train_casnn(
                    Xtr_sel, y_train,
                    Xva_sel, y_val,
                    lr=lr, batch=batch, epochs=args.epochs,
                    hidden=hidden, timesteps=timesteps, beta=beta, thr=thr,
                    device=args.device, seed=args.seed,
                    early_stop=args.early_stop, patience=args.patience, metric=args.metric,
                    trial=trial,
                )

                val_metric = meta["best_val_metric"]
                if val_metric is None:
                    val_metric = -1e9

                return val_metric

            sampler = optuna.samplers.TPESampler(seed=args.seed)
            pruner = optuna.pruners.MedianPruner(n_warmup_steps=5) if args.optuna_prune == 1 else optuna.pruners.NopPruner()
            study = optuna.create_study(
                direction="maximize",
                sampler=sampler,
                pruner=pruner,
                storage=args.optuna_storage,
                study_name=args.optuna_study,
                load_if_exists=bool(args.optuna_resume),
            )
            try:
                study.optimize(objective, n_trials=args.optuna_trials)
            except KeyboardInterrupt:
                print("\nOptuna interrupted. Best so far:")
                if study.best_trial is not None:
                    print("  value:", study.best_value)
                    print("  params:", study.best_params)
                return

            best = study.best_params
            print("\n=== OPTUNA BEST PARAMS ===")
            print(best)

            # FIX: keep val for early stopping during final retrain instead of blind training
            # This avoids overfitting on train+val with no stopping criterion
            train_eval_casnn(
                Xtr_sel, y_train,
                Xte_sel, y_test,
                X_val=Xva_sel, y_val=y_val,
                lr=best["lr"], batch=best["batch"], epochs=args.epochs,
                hidden=best["hidden"], timesteps=best["timesteps"], beta=best["beta"], thr=best["thr"],
                device=args.device, seed=args.seed,
                early_stop=args.early_stop, patience=args.patience, metric=args.metric,
            )

        elif args.tune == 1:
            print("\n=== CASNN TUNING (val set) ===")
            grid = {
                "lr": [args.lr, args.lr * 0.5],
                "timesteps": [args.timesteps, max(10, args.timesteps - 10)],
                "hidden": [args.hidden, args.hidden + 32],
                "thr": [args.thr, max(0.6, args.thr - 0.1)],
            }

            best_cfg = None
            best_metric = -1e9
            best_epoch = args.epochs

            for lr in grid["lr"]:
                for ts in grid["timesteps"]:
                    for hid in grid["hidden"]:
                        for thr in grid["thr"]:
                            print(f"\nTrial: lr={lr} ts={ts} hidden={hid} thr={thr}")
                            # FIX: train on train, use val for early stopping,
                            # select hyperparams by val metric — do NOT eval on test here
                            model, tmeta = _train_casnn(
                                Xtr_sel, y_train,
                                Xva_sel, y_val,
                                lr=lr, batch=args.batch, epochs=args.epochs,
                                hidden=hid, timesteps=ts, beta=args.beta, thr=thr,
                                device=args.device, seed=args.seed,
                                early_stop=args.early_stop, patience=args.patience, metric=args.metric,
                            )
                            val_metric = tmeta["best_val_metric"]
                            if val_metric is not None and val_metric > best_metric:
                                best_metric = val_metric
                                best_cfg = (lr, ts, hid, thr)
                                best_epoch = max(1, tmeta["best_epoch"])

            if best_cfg is None:
                best_cfg = (args.lr, args.timesteps, args.hidden, args.thr)

            print("\nBest tuning config:")
            print(f" lr={best_cfg[0]} timesteps={best_cfg[1]} hidden={best_cfg[2]} thr={best_cfg[3]}")
            print(f" best val {args.metric}: {best_metric:.4f} | best epoch: {best_epoch}")

            # FIX: keep val for early stopping during final retrain
            # Using best_epoch as total epochs with no early stopping was a rough proxy
            # that can overfit or undertrain. Instead, retrain with proper early stopping.
            train_eval_casnn(
                Xtr_sel, y_train,
                Xte_sel, y_test,
                X_val=Xva_sel, y_val=y_val,
                lr=best_cfg[0], batch=args.batch, epochs=args.epochs,
                hidden=best_cfg[2], timesteps=best_cfg[1], beta=args.beta, thr=best_cfg[3],
                device=args.device, seed=args.seed,
                early_stop=args.early_stop, patience=args.patience, metric=args.metric,
            )
        else:
            # FIX: keep val set separate for early stopping instead of merging into train
            # When not tuning/optuna, use train for training, val for early stopping, test for eval
            train_eval_casnn(
                Xtr_sel, y_train,
                Xte_sel, y_test,
                X_val=Xva_sel, y_val=y_val,
                lr=args.lr, batch=args.batch, epochs=args.epochs,
                hidden=args.hidden, timesteps=args.timesteps, beta=args.beta, thr=args.thr,
                device=args.device, seed=args.seed,
                early_stop=args.early_stop, patience=args.patience, metric=args.metric,
            )

    # Step 4: Run baselines on the same selected features for comparison
    if args.train_casnn == 1 and args.baselines == 1:
        selected_names = [all_feature_names[i] for i in idx]
        run_baselines(
            X_train=Xtr_sel, y_train=y_train,
            X_val=Xva_sel, y_val=y_val,
            X_test=Xte_sel, y_test=y_test,
            feature_names=selected_names,
        )


if __name__ == "__main__":
    main()
