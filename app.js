// UTM Campaign Builder: pure URL/storage utilities plus a safe DOM adapter.
"use strict";

const UTM_TYPES = Object.freeze(["source", "medium", "campaign"]);
const HISTORY_LIMIT = 15;
const HISTORY_KEY = "utm_history";
const MANAGED_KEYS = new Set(UTM_TYPES.map(type => "utm_" + type));

function parseTarget(input) {
    const raw = typeof input === "string" ? input.trim() : "";
    if (!raw) return null;
    // Complete web URLs only. A bare domain (optionally with a port) is convenient.
    const hasProtocol = /^https?:\/\//i.test(raw);
    const bareDomain = /^(?:[a-z0-9-]+\.)+[a-z0-9-]+(?::\d{1,5})?(?:[/?#]|$)/i.test(raw);
    if (!hasProtocol && !bareDomain) return null;
    if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
    try {
        const url = new URL(hasProtocol ? raw : "https://" + raw);
        if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
        return url;
    } catch {
        return null;
    }
}

function isAllowedTag(type, value, allowlist) {
    return UTM_TYPES.includes(type) && typeof value === "string" && !!allowlist[type]?.has(value);
}

function buildCampaign(input, selected, allowlist) {
    const url = parseTarget(input);
    if (!url) return { url: "", valid: false, reason: "Gib eine gültige HTTP- oder HTTPS-Zieladresse ein." };
    // This tool owns only these three fields. Clear all old copies (including case variants),
    // so labels cannot silently diverge from what is copied. Preserve content/term etc.
    for (const key of [...url.searchParams.keys()]) {
        if (MANAGED_KEYS.has(key.toLowerCase())) url.searchParams.delete(key);
    }
    let count = 0;
    for (const type of UTM_TYPES) {
        const value = selected[type];
        if (isAllowedTag(type, value, allowlist)) {
            url.searchParams.set("utm_" + type, value);
            count++;
        }
    }
    return { url: url.toString(), valid: count > 0,
        reason: count > 0 ? "" : "Wähle mindestens einen UTM-Parameter." };
}

function classifyLocation(urlText) {
    const host = parseTarget(urlText)?.hostname.toLowerCase().replace(/\.$/, "");
    if (host === "zuerich.allianzcinema.ch") return "zuerich";
    if (host === "basel.allianzcinema.ch") return "basel";
    if (host === "allianzcinema.ch" || host === "www.allianzcinema.ch") return "national";
    return "custom";
}

function sanitizeHistory(value) {
    if (!Array.isArray(value)) return [];
    return value.slice(0, HISTORY_LIMIT).flatMap(item => {
        if (!item || typeof item !== "object" || typeof item.url !== "string") return [];
        const url = parseTarget(item.url);
        if (!url || !UTM_TYPES.some(type => !!url.searchParams.get("utm_" + type))) return [];
        const id = typeof item.id === "number" || typeof item.id === "string" ? String(item.id) : "";
        if (!id || id.length > 100) return [];
        return [{
            id,
            url: url.toString(),
            timestamp: typeof item.timestamp === "string" ? item.timestamp.slice(0, 100) : "",
            source: url.searchParams.get("utm_source"),
            medium: url.searchParams.get("utm_medium"),
            campaign: url.searchParams.get("utm_campaign"),
            location: classifyLocation(url.toString())
        }];
    });
}

function readHistory(storage) {
    try {
        return sanitizeHistory(JSON.parse(storage.getItem(HISTORY_KEY) || "[]"));
    } catch {
        return [];
    }
}

function writeHistory(storage, history) {
    try {
        storage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, HISTORY_LIMIT)));
        return true;
    } catch {
        return false;
    }
}

if (typeof module === "object" && module.exports) {
    module.exports = { parseTarget, isAllowedTag, buildCampaign, classifyLocation, sanitizeHistory, readHistory, writeHistory };
}

if (typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", () => {
        const inputUrlPath = document.getElementById("url-path");
        const urlError = document.getElementById("url-error");
        const urlOutput = document.getElementById("url-output");
        const parametersPreview = document.getElementById("parameters-preview");
        const btnCopy = document.getElementById("btn-copy");
        const btnClear = document.getElementById("btn-clear");
        const btnClearHistory = document.getElementById("btn-clear-history");
        const historyList = document.getElementById("history-list");
        const draggablePills = [...document.querySelectorAll(".pill[draggable='true']")];
        const dropzones = [...document.querySelectorAll(".dropzone")];
        const allowlist = Object.fromEntries(UTM_TYPES.map(type => [type, new Set()]));
        for (const pill of draggablePills) {
            if (UTM_TYPES.includes(pill.dataset.type) && pill.dataset.value) {
                allowlist[pill.dataset.type].add(pill.dataset.value);
            }
        }

        // Accessing localStorage itself may throw in privacy/embedded contexts.
        let storage;
        try { storage = window.localStorage; } catch { storage = null; }
        const defaultUrl = inputUrlPath.defaultValue;
        const state = { targetUrl: inputUrlPath.value, source: null, medium: null, campaign: null,
            history: readHistory(storage), result: { url: "", valid: false } };

        function el(tag, className, content) {
            const element = document.createElement(tag);
            if (className) element.className = className;
            if (content !== undefined) element.textContent = content;
            return element;
        }

        function button(className, label, action, title = "") {
            const element = el("button", className, label);
            element.type = "button";
            if (title) {
                element.title = title;
                element.setAttribute("aria-label", title);
            }
            element.addEventListener("click", action);
            return element;
        }

        function showToast(message) {
            const toast = el("div", "toast-message", message);
            toast.setAttribute("role", "status");
            document.body.appendChild(toast);
            setTimeout(() => toast.remove(), 2800);
        }

        function persistHistory() {
            if (!writeHistory(storage, state.history)) {
                showToast("Verlauf kann nicht dauerhaft gespeichert werden.");
            }
        }

        function setSlot(type, value) {
            if (!isAllowedTag(type, value, allowlist)) return;
            state[type] = value;
            refresh();
        }

        function removeSlot(type) {
            if (!UTM_TYPES.includes(type)) return;
            state[type] = null;
            refresh();
        }

        function renderWorkspace() {
            for (const zone of dropzones) {
                const type = zone.dataset.type;
                if (!UTM_TYPES.includes(type)) continue;
                zone.replaceChildren();
                const value = state[type];
                if (value) {
                    const pill = el("div", "pill " + type + "-pill");
                    pill.append(el("span", "", value), button("pill-remove", "×", () => {
                        removeSlot(type);
                        const original = draggablePills.find(item => item.dataset.type === type && item.dataset.value === value);
                        original?.focus();
                    }, "Parameter " + type + " entfernen"));
                    zone.append(pill);
                } else {
                    zone.append(el("span", "dropzone-placeholder", "Drop " + type + " here"));
                }
            }
            for (const pill of draggablePills) {
                const selected = state[pill.dataset.type] === pill.dataset.value;
                pill.setAttribute("aria-pressed", String(selected));
                pill.classList.toggle("is-selected", selected);
            }
        }

        function renderResult() {
            const result = buildCampaign(state.targetUrl, state, allowlist);
            state.result = result;
            urlOutput.textContent = result.url;
            urlError.textContent = result.reason;
            urlError.hidden = !result.reason;
            inputUrlPath.setAttribute("aria-invalid", String(!parseTarget(state.targetUrl)));
            parametersPreview.replaceChildren();
            for (const type of UTM_TYPES) {
                if (!isAllowedTag(type, state[type], allowlist)) continue;
                const badge = el("div", "param-badge " + type + "-badge");
                badge.append(el("span", "label", "utm_" + type + ":"),
                    el("span", "value", state[type]));
                parametersPreview.append(badge);
            }
            btnCopy.disabled = !result.valid;
        }

        function refresh() {
            renderWorkspace();
            renderResult();
        }

        function configureDragAndDrop() {
            for (const pill of draggablePills) {
                pill.addEventListener("click", () => {
                    if (state[pill.dataset.type] === pill.dataset.value) removeSlot(pill.dataset.type);
                    else setSlot(pill.dataset.type, pill.dataset.value);
                });
                pill.addEventListener("dragstart", e => {
                    if (!e.dataTransfer) return;
                    pill.classList.add("dragging");
                    e.dataTransfer.setData("text/plain", JSON.stringify({ type: pill.dataset.type, value: pill.dataset.value }));
                    e.dataTransfer.effectAllowed = "move";
                });
                pill.addEventListener("dragend", () => pill.classList.remove("dragging"));
            }
            for (const zone of dropzones) {
                const type = zone.dataset.type;
                if (!UTM_TYPES.includes(type)) continue;
                const setDrag = active => {
                    zone.classList.toggle("dragover", active);
                    zone.classList.toggle("dragover-" + type, active);
                };
                zone.addEventListener("dragover", e => {
                    e.preventDefault();
                    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
                });
                zone.addEventListener("dragenter", e => { e.preventDefault(); setDrag(true); });
                zone.addEventListener("dragleave", () => setDrag(false));
                zone.addEventListener("drop", e => {
                    e.preventDefault();
                    setDrag(false);
                    try {
                        const data = JSON.parse(e.dataTransfer.getData("text/plain"));
                        if (data?.type !== type || !isAllowedTag(type, data.value, allowlist)) {
                            showToast("Bitte wähle einen passenden Tracking-Tag.");
                            return;
                        }
                        setSlot(type, data.value);
                    } catch { showToast("Dieser Inhalt ist kein gültiger Tracking-Tag."); }
                });
            }
        }

        function renderHistory() {
            historyList.replaceChildren();
            if (!state.history.length) {
                historyList.append(el("p", "no-history", "Noch keine UTM Links generiert. Nutze den Workspace oben, um deinen ersten Link zu erstellen."));
                return;
            }
            const labels = { zuerich: "⛵ Zürich", basel: "⛪ Basel", national: "🇨🇭 National", custom: "🔗 Custom" };
            for (const item of state.history) {
                const row = el("div", "history-item");
                const info = el("div", "history-info");
                const url = el("div", "history-url", item.url);
                url.title = item.url;
                const meta = el("div", "history-meta");
                meta.append(el("span", "", "🕒 " + item.timestamp), el("span", "", "📍 " + labels[classifyLocation(item.url)]));
                for (const type of UTM_TYPES) {
                    if (!item[type]) continue;
                    const field = el("span", "", type.charAt(0).toUpperCase() + type.slice(1) + ": ");
                    field.append(el("b", "", item[type]));
                    meta.append(field);
                }
                info.append(url, meta);
                const actions = el("div", "history-actions");
                actions.append(
                    button("btn-icon-only btn-copy-history", "📋", async () => {
                        if (await copyText(item.url)) showToast("Link aus Verlauf kopiert!");
                    }, "Link aus dem Verlauf kopieren"),
                    button("btn-icon-only btn-delete-item", "🗑️", () => {
                        state.history = state.history.filter(entry => entry.id !== item.id);
                        persistHistory();
                        renderHistory();
                        btnClearHistory.focus();
                    }, "Link aus dem Verlauf löschen"));
                row.append(info, actions);
                historyList.append(row);
            }
        }

        async function copyText(url) {
            try {
                await navigator.clipboard.writeText(url);
                return true;
            } catch {
                showToast("Kopieren fehlgeschlagen. Bitte manuell auswählen.");
                return false;
            }
        }

        async function copyCampaign() {
            const result = buildCampaign(state.targetUrl, state, allowlist);
            if (!result.valid) { showToast(result.reason); return; }
            const url = result.url;
            if (!await copyText(url)) return;
            showToast("Link kopiert!");
            if (state.history[0]?.url === url) return;
            const item = {
                id: window.crypto?.randomUUID?.() || String(Date.now()) + "-" + Math.random(),
                url,
                timestamp: new Date().toLocaleString("de-CH", { dateStyle: "short", timeStyle: "short" })
            };
            state.history = sanitizeHistory([item, ...state.history]);
            persistHistory();
            renderHistory();
        }

        inputUrlPath.addEventListener("input", e => {
            state.targetUrl = e.target.value.trim();
            renderResult();
        });
        btnCopy.addEventListener("click", copyCampaign);
        btnClear.addEventListener("click", () => {
            for (const type of UTM_TYPES) state[type] = null;
            inputUrlPath.value = defaultUrl;
            state.targetUrl = defaultUrl;
            refresh();
            showToast("Workspace zurückgesetzt!");
        });
        btnClearHistory.addEventListener("click", () => {
            if (window.confirm("Möchtest du den gesamten Verlauf wirklich löschen?")) {
                state.history = [];
                persistHistory();
                renderHistory();
                showToast("Verlauf gelöscht!");
            }
        });
        configureDragAndDrop();
        refresh();
        renderHistory();
    });
}
