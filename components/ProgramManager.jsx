"use client";
import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import * as XLSX from "xlsx";
import {
  Download, Plus, Trash2, Users, X, LayoutDashboard, GanttChartSquare, Layers,
  CalendarDays, ListChecks, FileCheck2, HelpCircle, GitBranch, RefreshCw,
  Save, Upload, AlertTriangle, Globe, Check, Columns3, Lock, FolderPlus, CloudOff
} from "lucide-react";
import { getRaw, getMany, setKey, listKeys, confirmAbsent, setAccessCode } from "@/lib/storageClient";

/* ================= palette & enums (frozen) ================= */
const C = {
  blue: "#0000A0", blueDark: "#000070", blueLight: "#E6E6F5", gold: "#FFB81C",
  ink: "#1A1A2E", line: "#E2E2EC", bg: "#F5F5FA", white: "#FFFFFF", sub: "#6B6B85",
};

const STATUSES = ["Not Started", "In Progress", "Blocked", "At Risk", "Done"];
const RISKS = ["None", "Low", "Medium", "High"];
const GATES = ["—", "Pending", "Cleared", "Failed"];
const PRIOS = ["Low", "Medium", "High", "Critical"];
const OQ_STATUS = ["Open", "In Discussion", "Answered", "Closed"];
const CR_STATUS = ["Raised", "Under Review", "Approved", "Rejected", "Implemented"];
const ROLES = ["Frontend", "Backend", "Onsite", "Design", "QA", "PM", "Other"];

const SS = { "Not Started": { bg: "#E9E9F0", fg: "#4B4B63" }, "In Progress": { bg: "#DBE0FF", fg: "#0000A0" }, "Blocked": { bg: "#FCE0E0", fg: "#B91C1C" }, "At Risk": { bg: "#FFF0CC", fg: "#9A6700" }, "Done": { bg: "#D6F3E0", fg: "#15803D" } };
const RS = { "None": { bg: "#E9E9F0", fg: "#4B4B63" }, "Low": { bg: "#D6F3E0", fg: "#15803D" }, "Medium": { bg: "#FFF0CC", fg: "#9A6700" }, "High": { bg: "#FCE0E0", fg: "#B91C1C" } };
const GS = { "—": { bg: "#E9E9F0", fg: "#4B4B63" }, "Pending": { bg: "#FFF0CC", fg: "#9A6700" }, "Cleared": { bg: "#D6F3E0", fg: "#15803D" }, "Failed": { bg: "#FCE0E0", fg: "#B91C1C" } };
const PSC = { "Low": { bg: "#E9E9F0", fg: "#4B4B63" }, "Medium": { bg: "#DBE0FF", fg: "#0000A0" }, "High": { bg: "#FFF0CC", fg: "#9A6700" }, "Critical": { bg: "#FCE0E0", fg: "#B91C1C" } };
const OS = { "Open": { bg: "#FFF0CC", fg: "#9A6700" }, "In Discussion": { bg: "#DBE0FF", fg: "#0000A0" }, "Answered": { bg: "#D6F3E0", fg: "#15803D" }, "Closed": { bg: "#E9E9F0", fg: "#4B4B63" } };
const CS = { "Raised": { bg: "#FFF0CC", fg: "#9A6700" }, "Under Review": { bg: "#DBE0FF", fg: "#0000A0" }, "Approved": { bg: "#D6F3E0", fg: "#15803D" }, "Rejected": { bg: "#FCE0E0", fg: "#B91C1C" }, "Implemented": { bg: "#E6E6F5", fg: "#000070" } };
const BADGE = { status: SS, risk: RS, gate: GS, prio: PSC, oq: OS, cr: CS };

/* ================= storage keys (pm: namespace — FROZEN) ================= */
const K = {
  projects: "pm:projects",
  members: "pm:members",
  actions: "pm:actions",
  signoffs: "pm:signoffs",
  questions: "pm:questions",
  changes: "pm:changes",
  scoped: (pid, coll) => `pm:proj:${pid}:${coll}`,
};
const COMMON_ID = "common";
const SCOPED = ["phases", "activities", "tasks"];
const CROSS = ["actions", "signoffs", "questions", "changes"];

const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const today = () => new Date().toISOString().slice(0, 10);

function weekRange() {
  const now = new Date();
  const day = (now.getDay() + 6) % 7; // Monday = 0
  const mon = new Date(now); mon.setDate(now.getDate() - day); mon.setHours(0, 0, 0, 0);
  const sun = new Date(mon); sun.setDate(mon.getDate() + 6); sun.setHours(23, 59, 59, 999);
  return [mon, sun];
}
const inThisWeek = (d) => {
  if (!d) return false;
  const [a, b] = weekRange();
  const t = new Date(d + "T12:00:00");
  return t >= a && t <= b;
};

/* ================= small UI atoms ================= */
function Badge({ map, value }) {
  const s = (BADGE[map] || {})[value] || { bg: "#E9E9F0", fg: "#4B4B63" };
  return <span className="badge" style={{ background: s.bg, color: s.fg }}>{value || "—"}</span>;
}

function AutoArea({ value, onChange, disabled, placeholder }) {
  const ref = useRef(null);
  const fit = () => { const el = ref.current; if (!el) return; el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; };
  useEffect(fit, [value]);
  return (
    <textarea ref={ref} rows={1} className="cell-area" value={value || ""} disabled={disabled}
      placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onFocus={fit} />
  );
}

function Modal({ title, children, onClose }) {
  return (
    <div className="modal-veil" role="dialog" aria-modal="true" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal-card glass-strong">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ fontWeight: 800, fontSize: 16, color: C.blueDark }}>{title}</div>
          <button className="btn btn-ghost" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ================= column widths (S / M / L) ================= */
const W = {
  S: { text: 120, area: 180, select: 110, date: 116, badge: 110 },
  M: { text: 160, area: 260, select: 130, date: 124, badge: 120 },
  L: { text: 220, area: 380, select: 150, date: 132, badge: 130 },
};

/* ============================================================
   Main component
   ============================================================ */
export default function ProgramManager() {
  const [boot, setBoot] = useState("loading"); // loading | ready | error | unauthorized
  const [bootMsg, setBootMsg] = useState("");
  const [projects, setProjects] = useState([]);   // [{id,name}]
  const [members, setMembers] = useState([]);     // [{id,name,role}]
  const [activePid, setActivePid] = useState(COMMON_ID);
  const [scoped, setScoped] = useState({ phases: [], activities: [], tasks: [] });
  const [commonScoped, setCommonScoped] = useState({ phases: [], activities: [], tasks: [] });
  const [cross, setCross] = useState({ actions: [], signoffs: [], questions: [], changes: [] });
  const [tab, setTab] = useState("week");
  const [colSize, setColSize] = useState("M");
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [modal, setModal] = useState(null); // {type, ...}

  // Dirty tracking: which storage keys hold unsaved local edits, and which
  // row ids were deleted locally (so a merge can't resurrect them).
  const dirtyRef = useRef(new Set());
  const deletedRef = useRef({}); // key -> Set(ids)
  const [dirtyCount, setDirtyCount] = useState(0);
  const stateRef = useRef({});
  stateRef.current = { projects, members, activePid, scoped, commonScoped, cross };

  const toast = useCallback((msg, kind = "ok") => {
    const id = uid();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  const markDirty = useCallback((key) => {
    dirtyRef.current.add(key);
    setDirtyCount(dirtyRef.current.size);
  }, []);

  /* ---------- resolve a storage key -> current rows + setter ---------- */
  const keyFor = useCallback((coll, pid) => {
    if (CROSS.includes(coll)) return K[coll];
    return K.scoped(pid ?? stateRef.current.activePid, coll);
  }, []);

  const rowsFor = useCallback((key) => {
    const s = stateRef.current;
    for (const c of CROSS) if (key === K[c]) return s.cross[c];
    for (const c of SCOPED) {
      if (key === K.scoped(s.activePid, c)) return s.scoped[c];
      if (key === K.scoped(COMMON_ID, c)) return s.commonScoped[c];
    }
    if (key === K.projects) return s.projects;
    if (key === K.members) return s.members;
    return null;
  }, []);

  const writeLocal = useCallback((key, rows) => {
    const s = stateRef.current;
    for (const c of CROSS) if (key === K[c]) return setCross((x) => ({ ...x, [c]: rows }));
    for (const c of SCOPED) {
      if (key === K.scoped(s.activePid, c)) return setScoped((x) => ({ ...x, [c]: rows }));
      if (key === K.scoped(COMMON_ID, c)) return setCommonScoped((x) => ({ ...x, [c]: rows }));
    }
    if (key === K.projects) return setProjects(rows);
    if (key === K.members) return setMembers(rows);
  }, []);

  /* ---------- boot: three-state load, seed only on confirmed absence ---------- */
  const loadCore = useCallback(async () => {
    setBoot("loading");
    const coreKeys = [K.projects, K.members, ...CROSS.map((c) => K[c])];
    const res = await getMany(coreKeys);
    if (!res.ok) {
      if (res.unauthorized) { setBoot("unauthorized"); return; }
      setBoot("error");
      setBootMsg("Could not reach storage. Nothing was written. Check your connection and retry.");
      return;
    }
    const out = {};
    for (const k of coreKeys) {
      const r = res.map[k];
      if (r.found) {
        out[k] = Array.isArray(r.value) ? r.value : [];
      } else {
        // Key looks new — triple-confirm before seeding an empty collection.
        const absent = await confirmAbsent(k);
        if (!absent) { setBoot("error"); setBootMsg("Storage read was ambiguous. Refusing to seed to protect existing data. Retry."); return; }
        const seed = [];
        const okW = await setKey(k, seed);
        if (!okW) { setBoot("error"); setBootMsg("Could not initialise storage. Retry."); return; }
        out[k] = seed;
      }
    }
    setProjects(out[K.projects]);
    setMembers(out[K.members]);
    setCross({ actions: out[K.actions], signoffs: out[K.signoffs], questions: out[K.questions], changes: out[K.changes] });
    setBoot("ready");
  }, []);

  const loadScopedFor = useCallback(async (pid) => {
    const keys = SCOPED.map((c) => K.scoped(pid, c)).concat(
      pid !== COMMON_ID ? SCOPED.map((c) => K.scoped(COMMON_ID, c)) : []
    );
    const res = await getMany(keys);
    if (!res.ok) { setOffline(true); return false; }
    setOffline(false);
    const pick = async (k) => {
      const r = res.map[k];
      if (r.found) return Array.isArray(r.value) ? r.value : [];
      const absent = await confirmAbsent(k);
      if (!absent) return null; // ambiguous — leave untouched
      await setKey(k, []);
      return [];
    };
    const next = {};
    for (const c of SCOPED) {
      const v = await pick(K.scoped(pid, c));
      if (v === null) return false;
      next[c] = v;
    }
    setScoped(next);
    if (pid !== COMMON_ID) {
      const cm = {};
      for (const c of SCOPED) {
        const v = await pick(K.scoped(COMMON_ID, c));
        if (v === null) return false;
        cm[c] = v;
      }
      setCommonScoped(cm);
    } else {
      setCommonScoped({ phases: [], activities: [], tasks: [] });
    }
    return true;
  }, []);

  useEffect(() => { loadCore(); }, [loadCore]);
  useEffect(() => { if (boot === "ready") loadScopedFor(activePid); }, [boot, activePid, loadScopedFor]);

  /* ---------- manual save: row-level merge, deletions honoured ---------- */
  const mergeRows = (remote, local, deletedIds) => {
    const del = deletedIds || new Set();
    const byId = new Map();
    for (const r of Array.isArray(remote) ? remote : []) {
      if (!del.has(r.id)) byId.set(r.id, r);
    }
    for (const l of local) {
      const ex = byId.get(l.id);
      if (!ex || (l.updatedAt || 0) >= (ex.updatedAt || 0)) byId.set(l.id, l);
    }
    return Array.from(byId.values());
  };

  const saveAll = useCallback(async ({ silent } = {}) => {
    const keys = Array.from(dirtyRef.current);
    if (keys.length === 0) return true;
    setSaving(true);
    let failed = false;
    for (const key of keys) {
      const local = rowsFor(key);
      if (local === null) { dirtyRef.current.delete(key); continue; }
      const remote = await getRaw(key);
      if (!remote.ok) { failed = true; continue; } // never write over an unreadable key
      const base = remote.found ? remote.value : [];
      const merged = mergeRows(base, local, deletedRef.current[key]);
      const okW = await setKey(key, merged);
      if (!okW) { failed = true; continue; }
      writeLocal(key, merged);
      dirtyRef.current.delete(key);
      delete deletedRef.current[key];
    }
    setDirtyCount(dirtyRef.current.size);
    setSaving(false);
    if (failed) {
      setOffline(true);
      toast("Some changes could not be saved — they are kept locally. Retry Save.", "warn");
      return false;
    }
    setOffline(false);
    setLastSaved(new Date());
    if (!silent) toast("Saved");
    return true;
  }, [rowsFor, writeLocal, toast]);

  /* ---------- background pull every 5s, skipping dirty collections ---------- */
  useEffect(() => {
    if (boot !== "ready") return;
    const t = setInterval(async () => {
      if (saving || document.hidden) return;
      setSyncing(true);
      const s = stateRef.current;
      const keys = [
        K.projects, K.members,
        ...CROSS.map((c) => K[c]),
        ...SCOPED.map((c) => K.scoped(s.activePid, c)),
        ...(s.activePid !== COMMON_ID ? SCOPED.map((c) => K.scoped(COMMON_ID, c)) : []),
      ].filter((k) => !dirtyRef.current.has(k));
      const res = await getMany(keys);
      if (res.ok) {
        setOffline(false);
        for (const k of keys) {
          const r = res.map[k];
          if (r && r.found && Array.isArray(r.value) && !dirtyRef.current.has(k)) writeLocal(k, r.value);
        }
      } else {
        setOffline(true);
      }
      setSyncing(false);
    }, 5000);
    return () => clearInterval(t);
  }, [boot, saving, writeLocal]);

  /* ---------- warn on unload with unsaved edits ---------- */
  useEffect(() => {
    const h = (e) => { if (dirtyRef.current.size > 0) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  /* ---------- row mutations ---------- */
  const updateRow = useCallback((coll, pid, id, patch) => {
    const key = keyFor(coll, pid);
    const rows = rowsFor(key) || [];
    writeLocal(key, rows.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: Date.now() } : r)));
    markDirty(key);
  }, [keyFor, rowsFor, writeLocal, markDirty]);

  const addRow = useCallback((coll, pid, template) => {
    const key = keyFor(coll, pid);
    const rows = rowsFor(key) || [];
    writeLocal(key, [...rows, { id: uid(), updatedAt: Date.now(), ...template }]);
    markDirty(key);
  }, [keyFor, rowsFor, writeLocal, markDirty]);

  const deleteRow = useCallback((coll, pid, id) => {
    const key = keyFor(coll, pid);
    setModal({
      type: "confirm",
      title: "Delete row",
      body: "This removes the row for everyone once saved. Continue?",
      confirmLabel: "Delete",
      danger: true,
      onConfirm: () => {
        const rows = rowsFor(key) || [];
        writeLocal(key, rows.filter((r) => r.id !== id));
        (deletedRef.current[key] ||= new Set()).add(id);
        markDirty(key);
        setModal(null);
      },
    });
  }, [keyFor, rowsFor, writeLocal, markDirty]);

  /* ---------- project & member management ---------- */
  const switchProject = useCallback(async (pid) => {
    if (pid === stateRef.current.activePid) return;
    if (dirtyRef.current.size > 0) {
      const ok = await saveAll({ silent: true });
      if (!ok) { toast("Save failed — staying on current project so nothing is lost.", "warn"); return; }
    }
    setActivePid(pid);
  }, [saveAll, toast]);

  const addProject = useCallback((name) => {
    const nm = (name || "").trim();
    if (!nm) return;
    if ([...projects.map((p) => p.name.toLowerCase()), "common", "all"].includes(nm.toLowerCase())) {
      toast("That name is taken (Common and All are reserved).", "warn"); return;
    }
    const row = { id: uid(), name: nm, updatedAt: Date.now() };
    setProjects((p) => [...p, row]);
    markDirty(K.projects);
    setModal(null);
    toast(`Project “${nm}” added — hit Save to share it.`);
  }, [projects, markDirty, toast]);

  const addMember = useCallback((name, role) => {
    const nm = (name || "").trim();
    if (!nm) return;
    setMembers((m) => [...m, { id: uid(), name: nm, role: role || "Other", updatedAt: Date.now() }]);
    markDirty(K.members);
    toast(`${nm} added — hit Save to share.`);
  }, [markDirty, toast]);

  const removeMember = useCallback((id) => {
    setMembers((m) => m.filter((x) => x.id !== id));
    (deletedRef.current[K.members] ||= new Set()).add(id);
    markDirty(K.members);
  }, [markDirty]);

  /* ---------- export / backup / restore ---------- */
  const projName = useCallback((pid) => {
    if (pid === COMMON_ID) return "Common";
    if (pid === "all") return "All";
    return (projects.find((p) => p.id === pid)?.name) || pid || "—";
  }, [projects]);

  const memberOpts = useMemo(() => members.map((m) => m.name), [members]);
  const projectOpts = useMemo(() => ["All", "Common", ...projects.map((p) => p.name)], [projects]);

  const sheetRows = useCallback((coll) => {
    const s = stateRef.current;
    const label = (r) => ({ ...r });
    if (CROSS.includes(coll)) return s.cross[coll].map(label);
    return [
      ...s.scoped[coll].map((r) => ({ Project: projName(s.activePid), ...r })),
      ...(s.activePid !== COMMON_ID ? s.commonScoped[coll].map((r) => ({ Project: "Common", ...r })) : []),
    ];
  }, [projName]);

  const clean = (rows) => rows.map(({ id, updatedAt, ...rest }) => rest);

  const exportTab = useCallback(async (coll, name) => {
    await saveAll({ silent: true });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(clean(sheetRows(coll))), name.slice(0, 31));
    XLSX.writeFile(wb, `PM-${name}-${today()}.xlsx`);
  }, [saveAll, sheetRows]);

  const exportAll = useCallback(async () => {
    await saveAll({ silent: true });
    const wb = XLSX.utils.book_new();
    const map = { phases: "Timeline", activities: "Activities", tasks: "Daily Tasks", actions: "Action Tracker", signoffs: "Sign-offs", questions: "Open Questions", changes: "Change Requests" };
    for (const [coll, nm] of Object.entries(map)) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(clean(sheetRows(coll))), nm.slice(0, 31));
    }
    XLSX.writeFile(wb, `Program-Manager-${projName(activePid)}-${today()}.xlsx`);
    toast("Workbook exported");
  }, [saveAll, sheetRows, projName, activePid, toast]);

  const backup = useCallback(async () => {
    const ok = await saveAll({ silent: true });
    if (!ok && dirtyRef.current.size > 0) { toast("Save failed — backup aborted to avoid a partial snapshot.", "warn"); return; }
    const l = await listKeys("pm:");
    if (!l.ok) { toast("Could not list storage for backup.", "warn"); return; }
    const dump = {};
    for (let i = 0; i < l.keys.length; i += 48) {
      const res = await getMany(l.keys.slice(i, i + 48));
      if (!res.ok) { toast("Backup read failed — try again.", "warn"); return; }
      for (const [k, r] of Object.entries(res.map)) if (r.found) dump[k] = r.value;
    }
    const blob = new Blob([JSON.stringify({ v: 2, exportedAt: new Date().toISOString(), data: dump }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `program-manager-backup-${today()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Backup downloaded");
  }, [saveAll, toast]);

  const fileRef = useRef(null);
  const onRestoreFile = useCallback((e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      let parsed;
      try { parsed = JSON.parse(rd.result); } catch { toast("Not a valid backup file.", "warn"); return; }
      const data = parsed?.data && typeof parsed.data === "object" ? parsed.data : null;
      if (!data) { toast("Backup file has no data section.", "warn"); return; }
      const keys = Object.keys(data).filter((k) => k.startsWith("pm:"));
      setModal({
        type: "confirm",
        title: "Restore backup",
        body: `This writes ${keys.length} stored collections from the backup over current shared data. Everyone sees the restored state. Continue?`,
        confirmLabel: "Restore",
        danger: true,
        onConfirm: async () => {
          setModal(null);
          let fail = 0;
          for (const k of keys) { if (!(await setKey(k, data[k]))) fail++; }
          if (fail) { toast(`${fail} keys failed to restore — run Restore again.`, "warn"); }
          else { toast("Backup restored"); }
          dirtyRef.current.clear(); deletedRef.current = {}; setDirtyCount(0);
          await loadCore();
        },
      });
    };
    rd.readAsText(f);
  }, [toast, loadCore]);

  /* ---------- derived: This Week ---------- */
  const visibleName = projName(activePid);
  const week = useMemo(() => {
    const s = { tasks: [], actions: [], signoffs: [], questions: [], blocked: [] };
    const all = [...scoped.tasks, ...(activePid !== COMMON_ID ? commonScoped.tasks : [])];
    s.tasks = all.filter((t) => inThisWeek(t.date) && t.status !== "Done");
    s.blocked = [...scoped.activities, ...scoped.phases].filter((r) => r.status === "Blocked" || r.risk === "High");
    const mine = (r) => r.project === visibleName || r.project === "All" || r.project === "Common";
    s.actions = cross.actions.filter((a) => mine(a) && a.status !== "Done" && (inThisWeek(a.due) || a.priority === "Critical"));
    s.signoffs = cross.signoffs.filter((r) => mine(r) && r.gate === "Pending");
    s.questions = cross.questions.filter((r) => mine(r) && (r.status === "Open" || r.status === "In Discussion"));
    return s;
  }, [scoped, commonScoped, cross, activePid, visibleName]);

  /* ---------- shared props for module-scope table ---------- */
  const tp = {
    w: W[colSize],
    dirtyKeys: dirtyRef.current,
    keyFor,
    onExport: exportTab,
    onAdd: addRow,
    onUpdate: updateRow,
    onDelete: deleteRow,
  };

  /* ---------- column definitions ---------- */
  const phaseNames = () => [...scoped.phases, ...(activePid !== COMMON_ID ? commonScoped.phases : [])].map((p) => p.name).filter(Boolean);
  const activityNames = () => [...scoped.activities, ...(activePid !== COMMON_ID ? commonScoped.activities : [])].map((a) => a.name).filter(Boolean);

  const phaseCols = [
    { key: "name", label: "Phase", type: "text", ph: "Phase name" },
    { key: "status", label: "Status", type: "select", opts: STATUSES, badge: "status" },
    { key: "gate", label: "Gate", type: "select", opts: GATES, badge: "gate" },
    { key: "plannedStart", label: "Planned start", type: "date" },
    { key: "plannedEnd", label: "Planned end", type: "date" },
    { key: "actualStart", label: "Actual start", type: "date" },
    { key: "actualEnd", label: "Actual end", type: "date" },
    { key: "owner", label: "Owner", type: "select", opts: () => memberOpts },
    { key: "risk", label: "Risk", type: "select", opts: RISKS, badge: "risk" },
    { key: "notes", label: "Notes", type: "area", ph: "Notes…" },
  ];
  const activityCols = [
    { key: "phase", label: "Phase", type: "select", opts: phaseNames },
    { key: "name", label: "Activity", type: "area", ph: "Activity" },
    { key: "owner", label: "Owner", type: "select", opts: () => memberOpts },
    { key: "status", label: "Status", type: "select", opts: STATUSES, badge: "status" },
    { key: "risk", label: "Risk", type: "select", opts: RISKS, badge: "risk" },
    { key: "plannedStart", label: "Planned start", type: "date" },
    { key: "plannedEnd", label: "Planned end", type: "date" },
    { key: "actualStart", label: "Actual start", type: "date" },
    { key: "actualEnd", label: "Actual end", type: "date" },
    { key: "deliverable", label: "Deliverable", type: "text", ph: "Output" },
    { key: "notes", label: "Notes", type: "area", ph: "Notes…" },
  ];
  const taskCols = [
    { key: "date", label: "Date", type: "date" },
    { key: "activity", label: "Activity", type: "select", opts: activityNames },
    { key: "task", label: "Task", type: "area", ph: "What's being done" },
    { key: "owner", label: "Owner", type: "select", opts: () => memberOpts },
    { key: "status", label: "Status", type: "select", opts: STATUSES, badge: "status" },
    { key: "blocker", label: "Blocker / notes", type: "area", ph: "Anything in the way" },
  ];
  const actionCols = [
    { key: "project", label: "Project", type: "select", opts: () => projectOpts },
    { key: "action", label: "Action", type: "area", ph: "Action item" },
    { key: "owner", label: "Owner", type: "select", opts: () => memberOpts },
    { key: "due", label: "Due", type: "date" },
    { key: "priority", label: "Priority", type: "select", opts: PRIOS, badge: "prio" },
    { key: "status", label: "Status", type: "select", opts: STATUSES, badge: "status" },
    { key: "notes", label: "Notes", type: "area", ph: "Notes…" },
  ];
  const signoffCols = [
    { key: "project", label: "Project", type: "select", opts: () => projectOpts },
    { key: "item", label: "Item", type: "area", ph: "What needs approval" },
    { key: "approver", label: "Approver", type: "text", ph: "Name" },
    { key: "gate", label: "Status", type: "select", opts: GATES, badge: "gate" },
    { key: "date", label: "Date", type: "date" },
    { key: "notes", label: "Notes", type: "area", ph: "Notes…" },
  ];
  const questionCols = [
    { key: "project", label: "Project", type: "select", opts: () => projectOpts },
    { key: "question", label: "Question", type: "area", ph: "Open question" },
    { key: "raisedBy", label: "Raised by", type: "select", opts: () => memberOpts },
    { key: "askedOn", label: "Asked on", type: "date" },
    { key: "status", label: "Status", type: "select", opts: OQ_STATUS, badge: "oq" },
    { key: "answer", label: "Answer", type: "area", ph: "Resolution…" },
  ];
  const changeCols = [
    { key: "project", label: "Project", type: "select", opts: () => projectOpts },
    { key: "title", label: "Change", type: "area", ph: "What's changing" },
    { key: "impact", label: "Impact", type: "area", ph: "Scope / time / cost impact" },
    { key: "priority", label: "Priority", type: "select", opts: PRIOS, badge: "prio" },
    { key: "status", label: "Status", type: "select", opts: CR_STATUS, badge: "cr" },
    { key: "raisedBy", label: "Raised by", type: "select", opts: () => memberOpts },
    { key: "date", label: "Date", type: "date" },
    { key: "notes", label: "Notes", type: "area", ph: "Notes…" },
  ];

  const TABS = [
    { id: "week", label: "This Week", icon: LayoutDashboard },
    { id: "phases", label: "Timeline", icon: GanttChartSquare },
    { id: "activities", label: "Activities", icon: Layers },
    { id: "tasks", label: "Daily Tasks", icon: CalendarDays },
    { id: "actions", label: "Action Tracker", icon: ListChecks },
    { id: "signoffs", label: "Sign-offs", icon: FileCheck2 },
    { id: "questions", label: "Open Questions", icon: HelpCircle },
    { id: "changes", label: "Change Requests", icon: GitBranch },
  ];

  const scopedRows = (coll) => [
    ...scoped[coll],
    ...(activePid !== COMMON_ID ? commonScoped[coll].map((r) => ({ ...r, __common: true })) : []),
  ];
  const isCommonRow = (r) => !!r.__common;

  /* ---------- boot screens ---------- */
  if (boot === "loading") {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
        <div className="glass" style={{ padding: "28px 40px", display: "flex", gap: 12, alignItems: "center" }}>
          <RefreshCw className="spin" size={18} color={C.blue} />
          <div style={{ fontWeight: 700, color: C.blueDark }}>Loading the board…</div>
        </div>
      </div>
    );
  }
  if (boot === "unauthorized") {
    return <PassGate onSubmit={(code) => { setAccessCode(code); try { sessionStorage.setItem("pmcode", code); } catch {} loadCore(); }} />;
  }
  if (boot === "error") {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }}>
        <div className="glass" style={{ padding: 28, maxWidth: 440, textAlign: "center" }}>
          <AlertTriangle size={28} color="#B91C1C" style={{ marginBottom: 10 }} />
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 8, color: C.blueDark }}>Couldn't load safely</div>
          <div style={{ fontSize: 13, color: C.sub, marginBottom: 16, lineHeight: 1.5 }}>{bootMsg}</div>
          <button className="btn btn-primary" onClick={loadCore}><RefreshCw size={14} />Retry</button>
        </div>
      </div>
    );
  }

  /* ---------- main render ---------- */
  return (
    <div style={{ maxWidth: 1440, margin: "0 auto", padding: "16px 16px 80px" }}>
      {/* header */}
      <header className="glass-strong" style={{ padding: "14px 18px", marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div aria-hidden style={{ width: 38, height: 38, borderRadius: 12, display: "grid", placeItems: "center", background: `linear-gradient(150deg, ${C.blue}, ${C.blueDark})`, boxShadow: "0 6px 16px rgba(0,0,160,.35), inset 0 1px 0 rgba(255,255,255,.4)" }}>
              <Layers size={19} color="#fff" />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 17, color: C.blueDark, letterSpacing: "-0.01em" }}>Program Manager</div>
              <div style={{ fontSize: 11.5, color: C.sub, fontWeight: 600 }}>
                {offline
                  ? <span style={{ color: "#B91C1C", display: "inline-flex", alignItems: "center", gap: 4 }}><CloudOff size={11} /> Storage unreachable — edits kept locally</span>
                  : dirtyCount > 0
                    ? <span style={{ color: "#9A6700" }}>{dirtyCount} unsaved change{dirtyCount > 1 ? "s" : ""}</span>
                    : lastSaved
                      ? `Saved ${lastSaved.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                      : "All changes saved"}
                {syncing && <RefreshCw size={10} className="spin" style={{ marginLeft: 6, verticalAlign: "-1px" }} />}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button className="btn" onClick={() => setColSize(colSize === "S" ? "M" : colSize === "M" ? "L" : "S")} title="Column width">
              <Columns3 size={14} />COL {colSize}
            </button>
            <button className="btn" onClick={() => setModal({ type: "members" })}><Users size={14} />Team ({members.length})</button>
            <button className="btn" onClick={exportAll}><Download size={14} />Export all</button>
            <button className="btn" onClick={backup}><Download size={14} />Backup</button>
            <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={14} />Restore</button>
            <button className="btn btn-save" disabled={saving || dirtyCount === 0} onClick={() => saveAll()}>
              {saving ? <RefreshCw size={14} className="spin" /> : <Save size={14} />}
              Save{dirtyCount > 0 ? ` (${dirtyCount})` : ""}
            </button>
          </div>
        </div>

        {/* project selector */}
        <div style={{ display: "flex", gap: 7, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
          <button className={`chip ${activePid === COMMON_ID ? "on" : ""}`} onClick={() => switchProject(COMMON_ID)}>
            <Globe size={12} />Common
          </button>
          {projects.map((p) => (
            <button key={p.id} className={`chip ${activePid === p.id ? "on" : ""}`} onClick={() => switchProject(p.id)}>{p.name}</button>
          ))}
          <button className="chip" onClick={() => setModal({ type: "addProject" })} style={{ borderStyle: "dashed" }}>
            <FolderPlus size={12} />New project
          </button>
        </div>
      </header>

      {/* tabs */}
      <nav className="glass tabbar" style={{ marginBottom: 12 }} aria-label="Sections">
        {TABS.map((t) => {
          const I = t.icon;
          return (
            <button key={t.id} className={`tab ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
              <I size={14} />{t.label}
            </button>
          );
        })}
      </nav>

      {/* content */}
      {tab === "week" && (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="kpi-grid">
            <div className="kpi glass"><div className="n">{week.tasks.length}</div><div className="l">Tasks this week</div></div>
            <div className="kpi glass"><div className="n">{week.actions.length}</div><div className="l">Actions due</div></div>
            <div className="kpi glass"><div className="n" style={{ color: week.blocked.length ? "#B91C1C" : undefined }}>{week.blocked.length}</div><div className="l">Blocked / high risk</div></div>
            <div className="kpi glass"><div className="n" style={{ color: week.signoffs.length ? "#9A6700" : undefined }}>{week.signoffs.length}</div><div className="l">Pending sign-offs</div></div>
            <div className="kpi glass"><div className="n">{week.questions.length}</div><div className="l">Open questions</div></div>
          </div>
          <WeekList title={`Tasks this week — ${visibleName}`} rows={week.tasks} render={(r) => <><b>{r.date || "—"}</b> · {r.task || "Untitled"} <Badge map="status" value={r.status} /> <span style={{ color: C.sub }}>{r.owner || ""}</span></>} />
          <WeekList title="Actions needing attention" rows={week.actions} render={(r) => <><Badge map="prio" value={r.priority} /> {r.action || "Untitled"} <span style={{ color: C.sub }}>· {r.owner || "unassigned"} · due {r.due || "—"}</span></>} />
          <WeekList title="Blocked or high-risk items" rows={week.blocked} render={(r) => <><Badge map="status" value={r.status} /> {r.name || "Untitled"} {r.risk ? <Badge map="risk" value={r.risk} /> : null}</>} />
          <WeekList title="Pending sign-offs" rows={week.signoffs} render={(r) => <>{r.item || "Untitled"} <span style={{ color: C.sub }}>· approver: {r.approver || "—"}</span></>} />
          <WeekList title="Open questions" rows={week.questions} render={(r) => <><Badge map="oq" value={r.status} /> {r.question || "Untitled"} <span style={{ color: C.sub }}>· {r.raisedBy || ""}</span></>} />
        </div>
      )}

      {tab === "phases" && (
        <GlassTable {...tp} coll="phases" pid={activePid} cols={phaseCols} rows={scopedRows("phases")}
          readonlyRows={isCommonRow}
          addTemplate={() => ({ name: "", status: "Not Started", gate: "—", risk: "None" })}
          emptyHint={`No phases yet for ${visibleName}.`} />
      )}
      {tab === "activities" && (
        <GlassTable {...tp} coll="activities" pid={activePid} cols={activityCols} rows={scopedRows("activities")}
          readonlyRows={isCommonRow}
          addTemplate={() => ({ name: "", status: "Not Started", risk: "None" })}
          emptyHint={`No activities yet for ${visibleName}.`} />
      )}
      {tab === "tasks" && (
        <GlassTable {...tp} coll="tasks" pid={activePid} cols={taskCols} rows={scopedRows("tasks")}
          readonlyRows={isCommonRow}
          addTemplate={() => ({ date: today(), status: "Not Started" })}
          emptyHint={`No daily tasks yet for ${visibleName}.`} />
      )}
      {tab === "actions" && (
        <GlassTable {...tp} coll="actions" pid={null} cols={actionCols} rows={cross.actions}
          addTemplate={() => ({ project: visibleName === "Common" ? "All" : visibleName, priority: "Medium", status: "Not Started" })} />
      )}
      {tab === "signoffs" && (
        <GlassTable {...tp} coll="signoffs" pid={null} cols={signoffCols} rows={cross.signoffs}
          addTemplate={() => ({ project: visibleName === "Common" ? "All" : visibleName, gate: "Pending" })} />
      )}
      {tab === "questions" && (
        <GlassTable {...tp} coll="questions" pid={null} cols={questionCols} rows={cross.questions}
          addTemplate={() => ({ project: visibleName === "Common" ? "All" : visibleName, askedOn: today(), status: "Open" })} />
      )}
      {tab === "changes" && (
        <GlassTable {...tp} coll="changes" pid={null} cols={changeCols} rows={cross.changes}
          addTemplate={() => ({ project: visibleName === "Common" ? "All" : visibleName, priority: "Medium", status: "Raised", date: today() })} />
      )}

      {/* modals */}
      {modal?.type === "confirm" && (
        <Modal title={modal.title} onClose={() => setModal(null)}>
          <div style={{ fontSize: 13.5, color: C.ink, lineHeight: 1.55, marginBottom: 18 }}>{modal.body}</div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="btn" onClick={() => setModal(null)}>Cancel</button>
            <button className={`btn ${modal.danger ? "btn-gold" : "btn-primary"}`} onClick={modal.onConfirm}><Check size={14} />{modal.confirmLabel || "Confirm"}</button>
          </div>
        </Modal>
      )}
      {modal?.type === "addProject" && <AddProjectModal onAdd={addProject} onClose={() => setModal(null)} />}
      {modal?.type === "members" && (
        <MembersModal members={members} onAdd={addMember} onRemove={removeMember} onClose={() => setModal(null)} />
      )}

      {/* toasts */}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast glass-strong" style={{ color: t.kind === "warn" ? "#B91C1C" : "#15803D" }}>
            {t.kind === "warn" ? <AlertTriangle size={15} /> : <Check size={15} />}{t.msg}
          </div>
        ))}
      </div>

      <input ref={fileRef} type="file" accept="application/json" style={{ display: "none" }} onChange={onRestoreFile} />
    </div>
  );

  /* ---------- inline sub-sections ---------- */
  function WeekList({ title, rows, render }) {
    return (
      <div className="glass" style={{ padding: 16 }}>
        <div style={{ fontWeight: 800, fontSize: 13, color: C.blueDark, textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 10 }}>{title}</div>
        {rows.length === 0
          ? <div style={{ fontSize: 13, color: C.sub }}>Nothing here — you're clear.</div>
          : <div style={{ display: "grid", gap: 6 }}>
              {rows.map((r) => (
                <div key={r.id} style={{ fontSize: 13, padding: "8px 10px", borderRadius: 10, background: "rgba(255,255,255,.5)", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  {render(r)}
                </div>
              ))}
            </div>}
      </div>
    );
  }
}

/* ================= module-scope modals ================= */
function PassGate({ onSubmit }) {
  const [code, setCode] = useState("");
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("pmcode");
      if (saved) { onSubmit(saved); }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }}>
      <div className="glass-strong" style={{ padding: 28, width: "min(380px,100%)" }}>
        <div style={{ fontWeight: 800, fontSize: 16, color: "#000070", marginBottom: 6 }}>Board passcode</div>
        <div style={{ fontSize: 13, color: "#6B6B85", marginBottom: 14 }}>This board is protected. Enter the shared passcode.</div>
        <input className="cell-input" type="password" value={code} placeholder="Passcode" autoFocus
          style={{ background: "#fff", border: "1px solid #E2E2EC", marginBottom: 12, padding: "10px 12px" }}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSubmit(code)} />
        <button className="btn btn-primary" style={{ width: "100%", justifyContent: "center" }} onClick={() => onSubmit(code)}>Open board</button>
      </div>
    </div>
  );
}

function AddProjectModal({ onAdd, onClose }) {
  const [name, setName] = useState("");
  return (
    <Modal title="New project" onClose={onClose}>
      <div style={{ fontSize: 13, color: "#6B6B85", marginBottom: 10 }}>Timeline, Activities and Daily Tasks are kept per project. “Common” and “All” are reserved.</div>
      <input className="cell-input" value={name} placeholder="Project name" autoFocus
        style={{ background: "#fff", border: "1px solid #E2E2EC", marginBottom: 14, padding: "10px 12px" }}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onAdd(name)} />
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={() => onAdd(name)}><Plus size={14} />Add project</button>
      </div>
    </Modal>
  );
}

function MembersModal({ members, onAdd, onRemove, onClose }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("Frontend");
  return (
    <Modal title="Team members" onClose={onClose}>
      <div style={{ display: "grid", gap: 6, maxHeight: 260, overflow: "auto", marginBottom: 14 }}>
        {members.length === 0 && <div style={{ fontSize: 13, color: "#6B6B85" }}>No members yet — add your team below.</div>}
        {members.map((m) => (
          <div key={m.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 10px", borderRadius: 10, background: "rgba(255,255,255,.55)" }}>
            <div style={{ fontSize: 13.5 }}><b>{m.name}</b> <span style={{ color: "#6B6B85", fontSize: 12 }}>· {m.role}</span></div>
            <button className="btn btn-ghost btn-danger" onClick={() => onRemove(m.id)} aria-label={`Remove ${m.name}`}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <input className="cell-input" value={name} placeholder="Name" style={{ background: "#fff", border: "1px solid #E2E2EC", flex: 1, padding: "8px 10px" }}
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (onAdd(name, role), setName(""))} />
        <select className="cell-select" value={role} style={{ background: "#fff", border: "1px solid #E2E2EC", width: 120 }} onChange={(e) => setRole(e.target.value)}>
          {ROLES.map((r) => <option key={r}>{r}</option>)}
        </select>
        <button className="btn btn-primary" onClick={() => { onAdd(name, role); setName(""); }}><Plus size={14} /></button>
      </div>
    </Modal>
  );
}

/* ================= module-scope table (stable identity — no focus loss) ================= */
function Cell({ col, row, onPatch, disabled, w }) {
  const v = row[col.key];
  if (col.type === "select") {
    const opts = typeof col.opts === "function" ? col.opts() : col.opts;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {col.badge && <Badge map={col.badge} value={v} />}
        <select className="cell-select" value={v || ""} disabled={disabled} onChange={(e) => onPatch({ [col.key]: e.target.value })}>
          <option value="">—</option>
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    );
  }
  if (col.type === "date") {
    return <input type="date" className="cell-input" value={v || ""} disabled={disabled} onChange={(e) => onPatch({ [col.key]: e.target.value })} />;
  }
  if (col.type === "area") {
    return <AutoArea value={v} disabled={disabled} onChange={(val) => onPatch({ [col.key]: val })} placeholder={col.ph} />;
  }
  return <input className="cell-input" value={v || ""} disabled={disabled} placeholder={col.ph} onChange={(e) => onPatch({ [col.key]: e.target.value })} />;
}

function GlassTable({ coll, pid, cols, rows, addTemplate, readonlyRows, emptyHint, w, dirtyKeys, keyFor, onExport, onAdd, onUpdate, onDelete }) {
  const key = keyFor(coll, pid);
  const isDirty = dirtyKeys.has(key);
  return (
    <div className="glass" style={{ padding: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8, flexWrap: "wrap" }}>
        <div style={{ fontSize: 12, color: C.sub, fontWeight: 600 }}>
          {rows.length} row{rows.length === 1 ? "" : "s"}{isDirty ? " · unsaved edits" : ""}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn" onClick={() => onExport(coll, coll)}><Download size={14} />Excel</button>
          {addTemplate && <button className="btn btn-primary" onClick={() => onAdd(coll, pid, addTemplate())}><Plus size={14} />Add row</button>}
        </div>
      </div>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              {cols.map((c) => <th key={c.key} style={{ minWidth: w[c.type] || w.text }}>{c.label}</th>)}
              <th style={{ width: 40 }} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const ro = readonlyRows ? readonlyRows(r) : false;
              return (
                <tr key={r.id} className={ro ? "readonly" : ""}>
                  {cols.map((c) => (
                    <td key={c.key}>
                      <Cell col={c} row={r} disabled={ro} w={w} onPatch={(patch) => onUpdate(coll, pid, r.id, patch)} />
                    </td>
                  ))}
                  <td>
                    {ro
                      ? <span title="Shared from Common — switch to Common to edit"><Lock size={14} color={C.sub} /></span>
                      : <button className="btn btn-ghost btn-danger" onClick={() => onDelete(coll, pid, r.id)} aria-label="Delete row"><Trash2 size={14} /></button>}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={cols.length + 1} style={{ textAlign: "center", padding: 28, color: C.sub }}>{emptyHint || "Nothing here yet — add the first row."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
