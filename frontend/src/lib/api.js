import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const createExperiment = (body) =>
  axios.post(`${API}/experiment`, body).then((r) => r.data);

export const advanceExperiment = (id, steps) =>
  axios.post(`${API}/experiment/${id}/advance`, { steps }).then((r) => r.data);

export const resetExperiment = (id) =>
  axios.post(`${API}/experiment/${id}/reset`).then((r) => r.data);
