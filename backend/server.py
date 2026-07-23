from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import math
import logging
import uuid
from pathlib import Path
from typing import Optional, Dict, Any
from pydantic import BaseModel, Field
import numpy as np

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

app = FastAPI(title="Causal Inference Engine")
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# In-memory experiment store (streaming simulation engine)
# ---------------------------------------------------------------------------
EXPERIMENTS: Dict[str, Dict[str, Any]] = {}

VARIANTS = {
    "clean": {
        "label": "Clean",
        "base": 0.10,
        "lift": 0.02,
        "spill": 0.0,
        "description": "True 2.0pp lift, no network interference. Sequential test should converge to the truth.",
    },
    "interference": {
        "label": "Interference",
        "base": 0.10,
        "lift": 0.01,
        "spill": 0.13,
        "description": "Direct 1.0pp lift PLUS spillover between cluster-mates (SUTVA violation). Interference detector should fire.",
    },
    "null": {
        "label": "Null",
        "base": 0.10,
        "lift": 0.0,
        "spill": 0.0,
        "description": "Zero true effect. Naive peeking screams 'significant'; always-valid method must not.",
    },
}


def _phi(z: float) -> float:
    """Standard normal CDF."""
    return 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))


def generate_dataset(variant: str, n: int, n_clusters: int, seed: int) -> Dict[str, np.ndarray]:
    cfg = VARIANTS[variant]
    rng = np.random.default_rng(seed)

    treatment = rng.integers(0, 2, n)
    cluster_id = rng.integers(0, n_clusters, n)
    dt = rng.exponential(1.0, n)
    timestamp = np.cumsum(dt)

    # Running fraction of treated cluster-mates among earlier arrivals.
    neighbor_frac = np.empty(n, dtype=float)
    tot = np.zeros(n_clusters, dtype=float)
    tr = np.zeros(n_clusters, dtype=float)
    for i in range(n):
        c = cluster_id[i]
        neighbor_frac[i] = (tr[c] / tot[c]) if tot[c] > 0 else 0.5
        tot[c] += 1.0
        tr[c] += treatment[i]

    p = cfg["base"] + cfg["lift"] * treatment + cfg["spill"] * (neighbor_frac - 0.5)
    p = np.clip(p, 0.001, 0.999)
    converted = rng.binomial(1, p)

    return {
        "user_id": np.arange(1, n + 1),
        "timestamp": timestamp,
        "treatment": treatment,
        "converted": converted,
        "cluster_id": cluster_id,
        "neighbor_frac": neighbor_frac,
    }


def compute_snapshot(exp: Dict[str, Any], k: int) -> Optional[Dict[str, Any]]:
    """Effect estimate, naive CI and always-valid (mSPRT) CI at k observations."""
    a = exp["arrays"]
    alpha = exp["alpha"]
    tau2 = exp["tau"] ** 2

    t = a["treatment"][:k]
    y = a["converted"][:k]
    nT = int(t.sum())
    nC = int(k - nT)
    if nT < 2 or nC < 2:
        return None

    xT = float(y[t == 1].sum())
    xC = float(y[t == 0].sum())
    pT = xT / nT
    pC = xC / nC
    delta = pT - pC

    pTv = min(max(pT, 1e-6), 1 - 1e-6)
    pCv = min(max(pC, 1e-6), 1 - 1e-6)
    var = pTv * (1 - pTv) / nT + pCv * (1 - pCv) / nC
    se = math.sqrt(var)

    # Naive fixed-sample two-proportion z-test (recomputed on every peek).
    z = delta / se if se > 0 else 0.0
    naive_p = 2.0 * (1.0 - _phi(abs(z)))
    naive_lo = delta - 1.96 * se
    naive_hi = delta + 1.96 * se

    # mSPRT with Gaussian mixture over the effect (information-based generalisation).
    V = 1.0 / var  # Fisher information for the difference
    denom = 1.0 + V * tau2
    log_lr = -0.5 * math.log(denom) + (V * V * tau2 * delta * delta) / (2.0 * denom)
    lr = math.exp(min(log_lr, 700.0))
    msprt_p = min(1.0, 1.0 / lr) if lr > 0 else 1.0
    h = math.sqrt((denom / (V * V * tau2)) * math.log(denom / (alpha * alpha)))
    msprt_lo = delta - h
    msprt_hi = delta + h

    return {
        "n": k, "nT": nT, "nC": nC, "xT": int(xT), "xC": int(xC),
        "pT": pT, "pC": pC, "delta": delta,
        "naive_p": naive_p, "naive_lo": naive_lo, "naive_hi": naive_hi,
        "msprt_p": msprt_p, "msprt_lo": msprt_lo, "msprt_hi": msprt_hi,
    }


def compute_interference(exp: Dict[str, Any], k: int) -> Dict[str, Any]:
    """OLS of converted ~ treatment + neighbor_frac; test the neighbor coefficient."""
    a = exp["arrays"]
    result = {"tested": False, "flag": False, "coef": 0.0, "tstat": 0.0,
              "pvalue": 1.0, "n": k, "severity": "none"}
    if k < 200:
        return result

    t = a["treatment"][:k].astype(float)
    nf = a["neighbor_frac"][:k].astype(float)
    y = a["converted"][:k].astype(float)

    if nf.std() < 1e-6 or t.std() < 1e-6:
        return result

    X = np.column_stack([np.ones(k), t, nf])
    try:
        XtX_inv = np.linalg.inv(X.T @ X)
        beta = XtX_inv @ (X.T @ y)
        resid = y - X @ beta
        dof = k - X.shape[1]
        sigma2 = float(resid @ resid) / dof
        cov = sigma2 * XtX_inv
        coef = float(beta[2])
        se_coef = math.sqrt(max(cov[2, 2], 1e-18))
        tstat = coef / se_coef
        pvalue = 2.0 * (1.0 - _phi(abs(tstat)))
    except np.linalg.LinAlgError:
        return result

    flag = (abs(tstat) > 3.0) and (pvalue < 0.01)
    severity = ("high" if abs(tstat) > 6.0 else "moderate") if flag else "none"
    result.update({"tested": True, "flag": flag, "coef": coef, "tstat": tstat,
                   "pvalue": pvalue, "severity": severity})
    return result


def _record_snapshots(exp: Dict[str, Any]):
    interval = exp["interval"]
    cursor = exp["cursor"]
    next_ms = exp["last_milestone"] + interval
    while next_ms <= cursor:
        snap = compute_snapshot(exp, next_ms)
        if snap is not None:
            exp["running_min_p"] = min(exp["running_min_p"], snap["msprt_p"])
            if snap["msprt_lo"] > 0 or snap["msprt_hi"] < 0:
                exp["ever_sig"] = True
            if snap["naive_p"] < exp["alpha"]:
                exp["naive_ever_sig"] = True
            exp["timeline"].append({
                "n": snap["n"], "delta": snap["delta"],
                "msprt_lo": snap["msprt_lo"], "msprt_hi": snap["msprt_hi"],
                "naive_lo": snap["naive_lo"], "naive_hi": snap["naive_hi"],
                "naive_p": snap["naive_p"], "msprt_p": snap["msprt_p"],
            })
        exp["last_milestone"] = next_ms
        next_ms += interval


def build_state(exp: Dict[str, Any]) -> Dict[str, Any]:
    cursor = exp["cursor"]
    current = compute_snapshot(exp, cursor)
    interference = compute_interference(exp, cursor)

    decision = "collecting"
    if current is not None:
        if current["msprt_lo"] > 0 or (exp["ever_sig"] and current["delta"] > 0):
            decision = "winner"
        elif current["msprt_hi"] < 0 or (exp["ever_sig"] and current["delta"] < 0):
            decision = "loser"

    a = exp["arrays"]
    lo = max(0, cursor - 15)
    log = []
    for i in range(lo, cursor):
        log.append({
            "user_id": int(a["user_id"][i]),
            "timestamp": float(a["timestamp"][i]),
            "treatment": int(a["treatment"][i]),
            "converted": int(a["converted"][i]),
            "cluster_id": int(a["cluster_id"][i]),
            "neighbor_frac": float(a["neighbor_frac"][i]),
        })
    log.reverse()

    return {
        "id": exp["id"],
        "variant": exp["variant"],
        "variant_label": VARIANTS[exp["variant"]]["label"],
        "description": VARIANTS[exp["variant"]]["description"],
        "true_effect": exp["true_effect"],
        "total": exp["total"],
        "cursor": cursor,
        "alpha": exp["alpha"],
        "tau": exp["tau"],
        "done": cursor >= exp["total"],
        "current": current,
        "decision": decision,
        "running_min_p": exp["running_min_p"],
        "naive_ever_sig": exp["naive_ever_sig"],
        "msprt_ever_sig": exp["ever_sig"],
        "interference": interference,
        "timeline": exp["timeline"],
        "log": log,
    }


class CreateExperiment(BaseModel):
    variant: str = "clean"
    n: int = Field(default=6000, ge=500, le=20000)
    n_clusters: int = Field(default=60, ge=5, le=500)
    alpha: float = Field(default=0.05, gt=0, lt=0.5)
    tau: float = Field(default=0.05, gt=0, lt=1)
    seed: int = 42


class Advance(BaseModel):
    steps: int = Field(default=50, ge=1, le=5000)


@api_router.get("/")
async def root():
    return {"message": "Causal Inference Engine online"}


@api_router.get("/variants")
async def get_variants():
    return {k: {"label": v["label"], "description": v["description"]} for k, v in VARIANTS.items()}


@api_router.post("/experiment")
async def create_experiment(body: CreateExperiment):
    if body.variant not in VARIANTS:
        raise HTTPException(status_code=400, detail="Unknown variant")
    eid = str(uuid.uuid4())
    arrays = generate_dataset(body.variant, body.n, body.n_clusters, body.seed)
    cfg = VARIANTS[body.variant]
    exp = {
        "id": eid, "variant": body.variant, "arrays": arrays,
        "total": body.n, "cursor": 0, "alpha": body.alpha, "tau": body.tau,
        "true_effect": cfg["lift"], "interval": max(20, body.n // 250),
        "timeline": [], "last_milestone": 0, "running_min_p": 1.0,
        "ever_sig": False, "naive_ever_sig": False,
    }
    EXPERIMENTS[eid] = exp
    return build_state(exp)


@api_router.get("/experiment/{eid}")
async def get_experiment(eid: str):
    exp = EXPERIMENTS.get(eid)
    if exp is None:
        raise HTTPException(status_code=404, detail="Experiment not found")
    return build_state(exp)


@api_router.post("/experiment/{eid}/advance")
async def advance_experiment(eid: str, body: Advance):
    exp = EXPERIMENTS.get(eid)
    if exp is None:
        raise HTTPException(status_code=404, detail="Experiment not found")
    exp["cursor"] = min(exp["cursor"] + body.steps, exp["total"])
    _record_snapshots(exp)
    return build_state(exp)


@api_router.post("/experiment/{eid}/reset")
async def reset_experiment(eid: str):
    exp = EXPERIMENTS.get(eid)
    if exp is None:
        raise HTTPException(status_code=404, detail="Experiment not found")
    exp["cursor"] = 0
    exp["timeline"] = []
    exp["last_milestone"] = 0
    exp["running_min_p"] = 1.0
    exp["ever_sig"] = False
    exp["naive_ever_sig"] = False
    return build_state(exp)


app.include_router(api_router)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)
