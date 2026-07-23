"""Backend tests for Real-Time Causal Inference Engine."""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://realtime-causality.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="session")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


def _create(s, variant, n=6000):
    r = s.post(f"{API}/experiment", json={"variant": variant, "n": n, "seed": 42})
    assert r.status_code == 200, r.text
    return r.json()


def _stream(s, eid, total, step=1000):
    state = None
    while True:
        r = s.post(f"{API}/experiment/{eid}/advance", json={"steps": step})
        assert r.status_code == 200
        state = r.json()
        if state["done"]:
            break
    return state


# Root & variants
def test_root(s):
    r = s.get(f"{API}/")
    assert r.status_code == 200
    assert "message" in r.json()


def test_variants(s):
    r = s.get(f"{API}/variants")
    assert r.status_code == 200
    d = r.json()
    assert set(d.keys()) == {"clean", "interference", "null"}
    for v in d.values():
        assert "label" in v and "description" in v


# Experiment creation
def test_create_experiment_clean(s):
    st = _create(s, "clean")
    assert "id" in st and st["variant"] == "clean"
    assert st["total"] == 6000
    assert st["timeline"] == []
    assert st["cursor"] == 0
    assert st["done"] is False
    assert st["decision"] == "collecting"
    assert st["interference"]["tested"] is False


def test_create_unknown_variant(s):
    r = s.post(f"{API}/experiment", json={"variant": "bogus"})
    assert r.status_code == 400


def test_404_unknown(s):
    r = s.get(f"{API}/experiment/does-not-exist")
    assert r.status_code == 404
    r2 = s.post(f"{API}/experiment/does-not-exist/advance", json={"steps": 10})
    assert r2.status_code == 404


# Advance grows timeline
def test_advance_grows_timeline(s):
    st = _create(s, "clean", n=2000)
    eid = st["id"]
    r = s.post(f"{API}/experiment/{eid}/advance", json={"steps": 500})
    assert r.status_code == 200
    d = r.json()
    assert d["cursor"] == 500
    assert len(d["timeline"]) >= 1
    assert d["current"] is not None


# CLEAN variant final state
def test_clean_stream_to_end(s):
    st = _create(s, "clean")
    eid = st["id"]
    final = _stream(s, eid, st["total"])
    assert final["done"] is True
    assert final["msprt_ever_sig"] is True
    assert final["decision"] == "winner"
    # delta near +0.02
    assert 0.005 < final["current"]["delta"] < 0.04


# NULL variant validity claim
def test_null_stream(s):
    st = _create(s, "null")
    eid = st["id"]
    final = _stream(s, eid, st["total"])
    assert final["done"] is True
    assert final["msprt_ever_sig"] is False
    assert final["naive_ever_sig"] is True
    assert final["decision"] != "winner"


# INTERFERENCE variant
def test_interference_flag(s):
    st = _create(s, "interference")
    eid = st["id"]
    # advance past 200 samples
    r = s.post(f"{API}/experiment/{eid}/advance", json={"steps": 1000})
    assert r.status_code == 200
    d = r.json()
    assert d["interference"]["tested"] is True
    assert d["interference"]["flag"] is True
    assert abs(d["interference"]["tstat"]) > 3.0


# Reset
def test_reset(s):
    st = _create(s, "clean", n=2000)
    eid = st["id"]
    s.post(f"{API}/experiment/{eid}/advance", json={"steps": 800})
    r = s.post(f"{API}/experiment/{eid}/reset")
    assert r.status_code == 200
    d = r.json()
    assert d["cursor"] == 0
    assert d["timeline"] == []
    assert d["msprt_ever_sig"] is False


def test_reset_404(s):
    r = s.post(f"{API}/experiment/nope/reset")
    assert r.status_code == 404
