(function (root) {
  "use strict";
  if (root.SEAuto) return;

  const ID = /^[A-Za-z0-9_-]{1,128}$/;

  // Contexto do editor
  function context() {
    let frame = window;
    for (let depth = 0; depth < 15; depth++) {
      try {
        const url = new URL(frame.location.href);
        const params=Object.fromEntries([...url.searchParams].map(([k,v])=>[k.toLowerCase(),v]));
        const revision = params.oidrevisionform || frame.document.querySelector?.('input[name="oidrevisionform"]')?.value || "";
        if (/\/generic\/gn_editor(?:\/|$)/i.test(url.pathname) &&
            params.classname?.toLowerCase() === "formeditor" && ID.test(revision)) {
          return {revision, origin: url.origin, direct: depth === 0};
        }
        if (frame === frame.parent) break;
        frame = frame.parent;
      } catch {
        break;
      }
    }
    return null;
  }

  function eligible(el) {
    return el instanceof HTMLTextAreaElement && !el.disabled && !el.readOnly &&
      !el.closest(".monaco-editor,.CodeMirror,.cm-editor,.ace_editor") && el.getClientRects().length;
  }

  function target(el) {
    if (!eligible(el)) return false;
    const visible = [...document.querySelectorAll("textarea")].filter(eligible);
    const named = visible.filter(x => /^(txformula|formula|preEditor_tx)$/i.test(x.id) || /^(txformula|formula|preEditor_tx)$/i.test(x.name));
    const editors = named.length ? named : visible;
    return editors.length === 1 && el === editors[0];
  }

  // Catálogo local
  let state = null;
  let serial = 0;
  let observing = false;
  let timer;

  function sameRevision(ctx) {
    return state && ctx && state.revision === ctx.revision && state.origin === ctx.origin;
  }

  async function refresh(force = false) {
    const ctx = context();
    if (!ctx) {
      state = null;
      serial++;
      if (observing) {
        observer.disconnect();
        observing = false;
      }
      return;
    }
    if (!observing) {
      observer.observe(document.documentElement, {childList: true, subtree: true});
      observing = true;
    }
    if (sameRevision(ctx) && !force) return;
    const version = ++serial;
    state = {...ctx, cat: null, expiresAt: 0, error: null, pending: true};

    try {
      const result = await chrome.runtime.sendMessage({type: "se-smart-metadata", revision: ctx.revision});
      if (version !== serial || !sameRevision(context())) return;
      state.pending = false;
      if (!result?.ok) throw new Error(result?.error || "Metadados indisponíveis.");
      if (result.catalog?.revision !== ctx.revision) throw new Error("Revisão divergente.");
      state.cat = result.catalog;
      state.expiresAt = result.expiresAt;
      console.info("[SESmart]", state.cat.groups.length, "fieldsets;", state.cat.fields.length, "campos.");
      if (state.cat.warnings?.length) console.warn("[SESmart]", state.cat.warnings);
    } catch (error) {
      if (version !== serial || !sameRevision(context())) return;
      state.pending = false;
      state.error = error.message;
      console.warn("[SESmart]", error.message);
    }
  }

  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => refresh(), 120);
  });

  document.addEventListener("focusin", () => refresh(), true);
  window.addEventListener("pageshow", () => refresh(), true);
  window.addEventListener("popstate", () => refresh(), true);
  chrome.runtime.onMessage.addListener(msg => {
    if (msg?.type === "se-smart-refresh" && context()?.revision === msg.revision) refresh(true);
  });

  // Expansão dos atalhos
  document.addEventListener("keydown", e => {
    if (e.defaultPrevented || e.isComposing || e.key !== "Tab" ||
        e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
    const ctx = context();
    const el = e.target;
    if (!ctx || !target(el) || el.selectionStart !== el.selectionEnd) return;

    const start = el.selectionStart;
    const left = el.value.lastIndexOf("\n", start - 1) + 1;
    const next = el.value.indexOf("\n", start);
    const right = next < 0 ? el.value.length : next;
    if (start !== right) return;
    const match = el.value.slice(left, right).match(/^(\s*)((?:hide|show|disable|enable|require|value|filled|show-filled|load)(?:\s+[^\n]*)?)$/i);
    if (!match) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    if (!sameRevision(ctx)) {
      refresh();
      return;
    }

    if (!state.cat || state.expiresAt <= Date.now()) {
      if (!state.pending) refresh(true);
      console.warn("[SESmart]", state.error || "Catálogo indisponível; tente Tab novamente após a captura.");
      return;
    }

    try {
      const result = root.SECore.plan(state.cat, match[2]);
      const text = typeof result==="string"?result:result.code;
      if(result.missing?.length && !window.confirm("Não foi possível identificar campos válidos nos fieldsets: "+result.missing.join(", ")+". Gerar somente os blocos confirmados?"))return;
      if(result.fallback?.length)console.info("[SESmart] show: campos alternativos usados em",result.fallback.length,"fieldsets.");
      const code = text.split("\n").map(line => line?match[1] + line:"").join("\n");
      el.setRangeText(code, left, right, "end");
      el.dispatchEvent(new Event("input", {bubbles: true}));
    } catch (error) {
      console.warn("[SESmart]", error.message);
      if(/^show(?:\s|$)/i.test(match[2]))window.alert?.(error.message);
    }
  }, true);

  root.SEAuto = {context, refresh};
  refresh();
})(globalThis);
