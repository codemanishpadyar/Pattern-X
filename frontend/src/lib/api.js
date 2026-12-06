import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { useAuth } from "@clerk/react";
import { toast } from "sonner";

export const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const publicApi = axios.create({ baseURL: `${BACKEND_URL}/api`, timeout: 60000 });

export const errMsg = (e) => {
  const d = e?.response?.data?.detail;
  if (typeof d === "string") return d;
  if (e?.response?.status === 429) return "Too many requests. Please wait a moment and try again.";
  if (e?.code === "ECONNABORTED") return "The request timed out. Please try again.";
  if (e?.request && !e?.response) return "Network problem – check your connection and try again.";
  return "Something went wrong. Please try again.";
};

let lastExpiredToast = 0;

export function useApi() {
  const { getToken } = useAuth();
  const ref = useRef(getToken);
  ref.current = getToken;
  return useMemo(() => {
    const inst = axios.create({ baseURL: `${BACKEND_URL}/api`, timeout: 120000 });
    inst.interceptors.request.use(async (cfg) => {
      const t = await ref.current();
      if (t) cfg.headers.Authorization = `Bearer ${t}`;
      return cfg;
    });
    inst.interceptors.response.use(
      (r) => r,
      (err) => {
        if (err?.response?.status === 401 && Date.now() - lastExpiredToast > 5000) {
          lastExpiredToast = Date.now();
          toast.error("Your session has expired. Please sign in again.");
        }
        return Promise.reject(err);
      }
    );
    return inst;
  }, []);
}

export function useFetch(path, deps = []) {
  const api = useApi();
  const [state, setState] = useState({ data: null, error: null, loading: !!path });
  const load = useCallback(async () => {
    if (!path) return setState({ data: null, error: null, loading: false });
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const { data } = await api.get(path);
      setState({ data, error: null, loading: false });
    } catch (e) {
      setState({ data: null, error: errMsg(e), loading: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, api, ...deps]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (d) => setState((s) => ({ ...s, data: d })) };
}

export async function downloadBlob(api, path, filename) {
  const res = await api.get(path, { responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const fmtNum = (v, d = 2) => {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  if (typeof v !== "number") return String(v);
  const a = Math.abs(v);
  if (Number.isInteger(v)) return v.toLocaleString();
  return v.toLocaleString(undefined, { maximumFractionDigits: a >= 1000 ? 0 : a >= 1 ? d : 4 });
};
export const fmtBytes = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(2)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const fmtDate = (s) => (s ? new Date(s).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—");
