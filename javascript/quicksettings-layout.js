(() => {
    "use strict";
    const mountedPanelRoots = new WeakMap();

    function findPanels(outer) {
        const script = outer.querySelector("#script_list");
        if (!script) return null;
        // Work only inside the extension area, before the native Script selector.
        // Gradio may place these groups in a generated .styler wrapper.
        for (let row = script.parentElement; row && outer.contains(row); row = row.parentElement) {
            const items = new Map();
            const titles = new Map();
            const slots = [];
            const occurrences = new Map();
            for (const [i, child] of [...row.children].entries()) {
                if (child.contains(script)) break;
                // A model-dependent panel may be hidden until Forge finishes loading its UI.
                const selector = ".gradio-accordion, details, .forge-moss-scheduler, [data-quicksettings-panel]";
                const panels = child.matches(selector) ? [child] : [...child.querySelectorAll(selector)];
                const top = panels.filter(panel => !panels.some(parent => parent !== panel && parent.contains(panel)));
                if (top.length !== 1) continue;
                const panel = top[0];
                const title = panel.matches(".forge-moss-scheduler") ? "MOSS Scheduler" :
                    panel.dataset.quicksettingsPanel || panel.querySelector(":scope > button.label-wrap, :scope > button, :scope > summary")
                        ?.textContent.trim().replace(/\s*[▸▾▼◀►▶]\s*$/, "").trim();
                if (!title) continue;
                const occurrence = (occurrences.get(title) || 0) + 1;
                occurrences.set(title, occurrence);
                const id = JSON.stringify([title, occurrence]);
                items.set(id, child);
                titles.set(id, title);
                slots.push(i + 1);
            }
            if (items.size >= 2) return {row, items, titles, slots};
            if (row === outer) break;
        }
        return null;
    }

    function mountPanels() {
        const app = gradioApp();
        const neo = !!app.querySelector("#quicksettings .quicksettings_row #forge_ui_preset, #quicksettings #setting_sd_modules");
        const host = neo ? "forgeneo" : app.querySelector("#quicksettings #forge_ui_preset") ? "forge" : "reforge";
        for (const tab of ["txt2img", "img2img"]) {
            const outer = app.querySelector("#" + tab + "_script_container");
            if (!outer || mountedPanelRoots.get(outer)?.isConnected) continue;
            const target = findPanels(outer);
            if (!target) continue;
            const {row, items, titles, slots} = target;
            mountedPanelRoots.set(outer, row);
            row.classList.add("qs-panel-layout");
            const movable = new Set(items.values());
            [...row.children].forEach((el, i) => {
                if (!movable.has(el)) el.style.order = i + 1;
            });
            mountEditor(row, items, host + ".extension-panels." + tab + ".v1",
                {vertical: true, titles, slots});
        }
    }

    function mountEditor(row, items, key, {vertical = false, titles, slots} = {}) {
        const defaults = [...items.keys()];
        const normalize = (stored) => [...new Set([...(Array.isArray(stored) ? stored : []), ...defaults])].filter(id => items.has(id));
        let saved = defaults;
        try { saved = normalize(JSON.parse(localStorage.getItem(key))); } catch (_) { /* native order */ }
        let order = saved.slice();
        let editing = false;
        let dragging = null;
        let marker = null;

        const tools = document.createElement("div");
        tools.className = "qs-layout-tools";
        const status = document.createElement("span");
        status.className = "qs-layout-status";
        status.setAttribute("role", "status");
        function button(label, action, visible) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "qs-layout-action";
            b.textContent = label;
            const actionId = {"Save and lock":"save","Cancel":"cancel","Reset layout":"reset"}[label];
            if (actionId) b.dataset.qsAction = actionId;
            b.hidden = !visible;
            b.addEventListener("click", action);
            tools.append(b);
            return b;
        }
        const edit = button(vertical ? "Edit panel order" : "Edit layout", () => {
            order = saved.slice();
            mode(true);
            handles.get(order[0])?.focus();
        }, true);
        const save = button("Save and lock", () => {
            try { localStorage.setItem(key, JSON.stringify(order)); }
            catch (_) {
                status.textContent = "Couldn't save the layout. Check your browser storage settings.";
                return;
            }
            saved = order.slice();
            mode(false);
            status.textContent = "Layout saved.";
            edit.focus();
        });
        const cancel = button("Cancel", () => {
            order = saved.slice();
            render();
            mode(false);
            edit.focus();
        });
        const reset = button("Reset layout", () => {
            order = defaults.slice();
            render();
            status.textContent = "Original order restored. Save to keep it.";
        });
        tools.append(status);
        if (vertical) row.prepend(tools);
        else row.append(tools);

        const handles = new Map();
        for (const [id, el] of items) {
            const field = el.matches('[id^="setting_"], #forge_ui_preset, #forge_ui_dtype') ? el : el.querySelector('[id^="setting_"], #forge_ui_preset, #forge_ui_dtype');
            const title = titles?.get(id) || field?.querySelector("label span, legend, label")?.textContent.trim() || id;
            el.classList.add("qs-layout-item");
            const grip = document.createElement("button");
            grip.type = "button";
            grip.className = "qs-layout-grip";
            grip.hidden = true;
            grip.textContent = "⠿";
            grip.title = "Drag or use the arrow keys to move";
            grip.setAttribute("aria-label", title + ": " + grip.title);
            handles.set(id, grip);
            el.append(grip);
            grip.addEventListener("keydown", event => {
                const step = {ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1}[event.key];
                if (!editing || !step || event.altKey || event.ctrlKey || event.metaKey) return;
                event.preventDefault();
                const adjacent = order[order.indexOf(id) + step];
                if (adjacent) move(id, adjacent, step > 0);
            });
            grip.addEventListener("dragstart", event => {
                if (!editing) { event.preventDefault(); return; }
                dragging = id;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", id);
            });
            grip.addEventListener("dragend", clearDrag);
            el.addEventListener("dragover", event => {
                if (!editing || !dragging || dragging === id) { clearMarker(); return; }
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const rect = el.getBoundingClientRect();
                const after = (vertical ? event.clientY >= rect.top + rect.height / 2 : event.clientX >= rect.left + rect.width / 2);
                if (marker?.el === el && marker.after === after) return;
                clearMarker();
                marker = {el, after};
                el.classList.add(after ? "qs-layout-after" : "qs-layout-before");
            });
            el.addEventListener("dragleave", event => {
                if (marker?.el === el && !(event.relatedTarget instanceof Node && el.contains(event.relatedTarget))) clearMarker();
            });
            el.addEventListener("drop", event => {
                if (!editing || !dragging || dragging === id) return;
                event.preventDefault();
                const rect = el.getBoundingClientRect();
                move(dragging, id, (vertical ? event.clientY >= rect.top + rect.height / 2 : event.clientX >= rect.left + rect.width / 2));
                clearDrag();
            });
        }
        row.addEventListener("keydown", event => {
            if (editing && event.key === "Escape" && event.target.closest(".qs-layout-grip, .qs-layout-tools")) {
                event.preventDefault();
                event.stopPropagation();
                cancel.click();
            }
        });

        function clearMarker() {
            if (marker) marker.el.classList.remove("qs-layout-before", "qs-layout-after");
            marker = null;
        }
        function clearDrag() {
            clearMarker();
            dragging = null;
        }
        function move(id, target, after) {
            const next = order.filter(x => x !== id);
            next.splice(next.indexOf(target) + Number(after), 0, id);
            order = next;
            render();
            status.textContent = "Moved to position " + (order.indexOf(id) + 1) + " / " + order.length;
        }
        function render() {
            order.forEach((id, i) => { items.get(id).style.order = slots?.[i] ?? (i + 1); });
        }
        function mode(active) {
            editing = active;
            clearDrag();
            row.classList.toggle("qs-layout-editing", editing);
            edit.hidden = editing;
            save.hidden = cancel.hidden = reset.hidden = !editing;
            for (const grip of handles.values()) {
                grip.hidden = !editing;
                grip.draggable = editing;
            }
            status.textContent = "";
        }
        render();
    }
    onUiLoaded(mountPanels);
    onAfterUiUpdate(mountPanels);
})();

(() => {
    "use strict";

    const mounted = new WeakSet();
    const selector = '[id^="setting_"], #forge_ui_preset, #forge_ui_dtype';
    const displayNames = {
        emphasis: "Emphasis Mode",
        forge_neo_auto_vram_purge_mode: "After-generation memory policy",
        randn_source: "Random number generator source",
        eta_noise_seed_delta: "Eta noise seed delta",
        forge_generation_queue_enabled: "Enable generation queue (txt2img)",
        forge_system_monitor_enabled: "Show monitor",
        always_discard_next_to_last_sigma: "Always discard next-to-last sigma",
        CLIP_stop_at_last_layers: "Clip Skip",
        sd_model_checkpoint: "Checkpoint",
        sd_modules: "VAE / Text Encoder",
        sd_text_encoder: "Text Encoder",
        sd_vae: "SD VAE",
        forge_ui_preset: "UI Preset",
        forge_ui_dtype: "Diffusion in Low Bits",
    };
    function settingLabel(field, id, labels) {
        if (labels.has(field.id)) return labels.get(field.id);
        if (displayNames[id]) return displayNames[id];
        // Radio option labels describe values, not the setting itself.
        const radio = field.matches("fieldset, .gradio-radio");
        const direct = [field.querySelector("legend"), field.querySelector("[data-testid='block-info']"),
            radio ? null : field.querySelector("label > span")];
        for (const el of direct) {
            const text = el?.textContent?.trim();
            if (text) return text;
        }
        const human = id.replace(/[_-]+/g, " ").trim();
        return human.charAt(0).toUpperCase() + human.slice(1);
    }
    function mount() {
        const top = gradioApp().querySelector("#quicksettings");
        if (!top || mounted.has(top)) return;
        const neoRows = [...top.children].filter(el => el.classList.contains("quicksettings_row"));
        const neo = neoRows.some(row => row.querySelector("#setting_sd_modules"));
        if (!neo && top.querySelector("#forge_ui_preset") && top.querySelector("#forge_refresh_checkpoint")
            && !top.querySelector("#setting_sd_modules")) return;
        const hosts = neo ? neoRows : [top];
        const key = (neo ? "forgeneo" : "reforge") + ".native-quicksettings-order.v2";
        const configuration = window.gradio_config?.components;
        const labels = new Map();
        if (Array.isArray(configuration)) for (const {props} of configuration) {
            if (props?.elem_id && typeof props.label === "string" && props.label.trim()) {
                labels.set(props.elem_id, props.label.trim());
            }
        }
        const units = new Map();
        const anchors = new Map();

        for (const [index, row] of hosts.entries()) {
            for (const el of [...row.children]) {
                const inner = el.matches(selector) ? [el] : [...el.querySelectorAll(selector)];
                if (inner.length !== 1) continue;
                const field = inner[0];
                const id = field.id.replace(/^setting_/, "");
                if (!id || units.has(id)) continue;
                const refreshId = neo && id === "sd_modules" ? "forge_refresh_checkpoint" : "refresh_" + id;
                const refresh = [...row.children].find(child => child.id === refreshId);
                const label = settingLabel(field, id, labels);
                units.set(id, {el, row: index, label, members: refresh ? [el, refresh] : [el]});
            }
        }
        if (units.size < 2) return;
        mounted.add(top);

        if (!top.getBoundingClientRect().width) { mounted.delete(top); return; }
        const defaults = neo ? hosts.map((_, i) => [...units].filter(([, unit]) => unit.row === i).map(([id]) => id)) : [[]];
        if (!neo) {
            let previous;
            for (const [id, unit] of units) {
                const rect = unit.el.getBoundingClientRect();
                if (previous && rect.width > 0 && rect.left < previous.left - 5 && rect.top >= previous.bottom - 6)
                    defaults.push([]);
                defaults[defaults.length - 1].push(id);
                if (rect.width > 0) previous = rect;
            }
            while (defaults.length < 2) defaults.push([]);
        }
        const ends = hosts.map(row => {
            const end = document.createComment("quicksettings end");
            row.append(end);
            return end;
        });
        for (const unit of units.values()) for (const node of unit.members) {
            const mark = document.createComment("quicksettings position");
            node.before(mark);
            anchors.set(node, mark);
        }
        const native = JSON.stringify(defaults);
        const copy = rows => rows.map(ids => ids.slice());
        function read() {
            try {
                const value = JSON.parse(localStorage.getItem(key));
                if (!Array.isArray(value) || !value.every(Array.isArray)) return copy(defaults);
                if (neo && value.length !== defaults.length) return copy(defaults);
                if (!neo && value.length === 1) {
                    let at = 0;
                    const migrated = defaults.map((ids, i) => {
                        const row = value[0].slice(at, i === defaults.length - 1 ? undefined : at + ids.length);
                        at += ids.length;
                        return row;
                    });
                    value.splice(0, 1, ...migrated);
                }
                if (!neo && (value.length < 2 || value.length > units.size + 1)) return copy(defaults);
                const used = new Set();
                const rows = value.map(ids => ids.filter(id => {
                    if (!units.has(id) || used.has(id)) return false;
                    used.add(id);
                    return true;
                }));
                defaults.forEach((ids, i) => rows[Math.min(i, rows.length - 1)].push(...ids.filter(id => !used.has(id))));
                return rows;
            } catch (_) { return copy(defaults); }
        }

        let saved = read(), draft;
        let breaks = [];
        function apply(rows) {
            // Move existing controls only. The host owns all dimensions, styling, and events.
            for (const el of breaks) el.remove();
            breaks = [];
            if (JSON.stringify(rows) === native) {
                for (const [node, mark] of anchors) if (node.previousSibling !== mark) mark.after(node);
                return;
            }
            for (const node of anchors.keys()) node.remove();
            if (!neo) {
                const slots = defaults.flat();
                let slot = 0;
                for (const [i, rowIds] of rows.entries()) {
                    for (const [n, id] of rowIds.entries()) {
                        const at = units.get(slots[slot++])?.el;
                        const mark = at ? anchors.get(at) : ends[0];
                        const fragment = document.createDocumentFragment();
                        if (i > 0 && n === 0 && slot > 1) {
                            const lineBreak = document.createElement("span");
                            lineBreak.className = "qs-native-line-break";
                            lineBreak.setAttribute("aria-hidden", "true");
                            fragment.append(lineBreak);
                            breaks.push(lineBreak);
                        }
                        fragment.append(...units.get(id).members);
                        if (at) mark.after(fragment);
                        else mark.before(fragment);
                    }
                }
                return;
            }
            rows.forEach((ids, i) => {
                ids.forEach((id, slot) => {
                    const at = units.get(defaults[i][slot])?.el;
                    const insert = at ? anchors.get(at) : ends[i];
                    const fragment = document.createDocumentFragment();
                    fragment.append(...units.get(id).members);
                    if (at) insert.after(fragment);
                    else insert.before(fragment);
                });
            });
        }
        if (JSON.stringify(saved) !== native) apply(saved);

        const bar = document.createElement("div");
        bar.className = "qs-native-tools";
        const open = document.createElement("button");
        open.type = "button";
        open.textContent = "Edit layout";
        open.title = "Edit layout";
        open.setAttribute("aria-label", "Edit layout");
        bar.append(open);
        top.append(bar);

        function placeButton() {
            const outer = top.getBoundingClientRect();
            if (!top.isConnected || outer.width === 0) { bar.hidden = true; return; }
            bar.hidden = false;
            const fields = hosts.flatMap(row => [...row.children]).filter(el => el !== bar)
                .map(el => el.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
            function dock(x, y) {
                if (bar.parentElement !== top) top.append(bar);
                bar.classList.remove("qs-native-flow");
                const frame = bar.offsetParent?.getBoundingClientRect() || {left:0,top:0};
                bar.style.left = Math.round(x - frame.left) + "px";
                bar.style.top = Math.round(y - frame.top) + "px";
                bar.style.visibility = "visible";
            }
            const box = open.getBoundingClientRect();
            for (const rect of fields.slice().sort((a,b) => a.top - b.top)) {
                if (rect.height < box.height) continue;
                const y = rect.bottom - box.height;
                const overlap = fields.filter(x => x.top < y + box.height && x.bottom > y);
                const right = Math.max(...overlap.map(x => x.right));
                if (outer.right - right >= box.width + 8) {
                    dock(outer.right - box.width, y);
                    return;
                }
            }
            const following = top.nextElementSibling === bar ? bar.nextElementSibling : top.nextElementSibling;
            const next = following?.getBoundingClientRect();
            if (next?.width > 0 && next.height >= box.height && !following.matches("input, button, select, textarea, [role='button']")) {
                const controls = [...following.querySelectorAll("input, button, select")].map(el=>el.getBoundingClientRect())
                    .filter(x=>x.width > 0 && x.height > 0);
                const right = Math.max(next.left, ...controls.map(x=>x.right));
                if (Math.min(outer.right, next.right) - right >= box.width + 8) {
                    dock(Math.min(outer.right, next.right) - box.width, next.top);
                    return;
                }
            }
            // In a packed layout, retain a normal button in flow rather than shrinking or covering native controls.
            if (top.nextElementSibling !== bar) top.after(bar);
            bar.classList.add("qs-native-flow");
            bar.style.left = "";
            bar.style.top = "";
            bar.style.visibility = "visible";
        }
        const schedulePlace = () => requestAnimationFrame(placeButton);
        const observer = new ResizeObserver(() => {
            if (!top.isConnected) { observer.disconnect(); return; }
            schedulePlace();
        });
        observer.observe(top);
        for (const unit of units.values()) observer.observe(unit.el);
        schedulePlace();

        const dialog = document.createElement("dialog");
        dialog.className = "qs-native-dialog";
        dialog.setAttribute("aria-label", "Edit quicksettings layout");
        const title = document.createElement("h2");
        title.textContent = "Edit quicksettings layout";
        const hint = document.createElement("p");
        hint.textContent = "Drag items within or between rows. Native control sizes are kept.";
        const lists = document.createElement("div");
        lists.className = "qs-native-lists";
        const actions = document.createElement("div");
        actions.className = "qs-native-actions";
        const status = document.createElement("span");
        status.setAttribute("role", "status");
        actions.append(status);
        dialog.append(title, hint, lists, actions);
        document.body.append(dialog);

        function button(parent, label, action, tooltip) {
            const b = document.createElement("button");
            b.type = "button";
            b.textContent = label;
            const actionId = {"Save and lock":"save","Cancel":"cancel","Reset layout":"reset"}[label];
            if (actionId) b.dataset.qsAction = actionId;
            if (tooltip) { b.title = tooltip; b.setAttribute("aria-label", tooltip); }
            b.addEventListener("click", action);
            parent.append(b);
            return b;
        }
        button(actions, "Reset layout", () => { draft = copy(defaults); draw(); });
        button(actions, "Cancel", () => dialog.close());
        button(actions, "Save and lock", () => {
            try {
                if (JSON.stringify(draft) === native) localStorage.removeItem(key);
                else localStorage.setItem(key, JSON.stringify(draft));
            } catch (_) {
                status.textContent = "The browser could not save the layout.";
                return;
            }
            saved = copy(draft);
            apply(saved);
            schedulePlace();
            dialog.close();
        });

        let dragged;
        function move(id, row, before) {
            const from = draft.find(ids => ids.includes(id));
            if (!from || id === before) return;
            from.splice(from.indexOf(id), 1);
            const to = draft[row];
            const i = before == null ? -1 : to.indexOf(before);
            to.splice(i < 0 ? to.length : i, 0, id);
            draw();
            [...lists.querySelectorAll("[data-qs-item]")].find(el => el.dataset.qsItem === id)?.focus();
        }
        function draw() {
            lists.replaceChildren();
            draft.forEach((ids, row) => {
                const section = document.createElement("section");
                const label = document.createElement("h3");
                label.textContent = "Row " + (row + 1);
                const list = document.createElement("ol");
                list.addEventListener("dragover", e => { if (dragged) e.preventDefault(); });
                list.addEventListener("drop", e => {
                    if (!dragged) return;
                    e.preventDefault();
                    move(dragged, row, null);
                    dragged = null;
                });
                ids.forEach((id, i) => {
                    const item = document.createElement("li");
                    item.tabIndex = 0;
                    item.draggable = true;
                    item.dataset.qsItem = id;
                    const name = document.createElement("span");
                    name.textContent = units.get(id).label;
                    item.append(name);
                    button(item, "↑", () => move(id, row, ids[i - 1]), "Move " + name.textContent + " up").disabled = i === 0;
                    button(item, "↓", () => move(id, row, ids[i + 2]), "Move " + name.textContent + " down").disabled = i === ids.length - 1;
                    if (draft.length === 2)
                        button(item, row === 0 ? "Row 2" : "Row 1", () => move(id, 1 - row, null),
                            "Move " + name.textContent + " to row " + (2 - row));
                    else {
                        if (row > 0) button(item, "Row " + row, () => move(id, row - 1, null),
                            "Move " + name.textContent + " to row " + row);
                        if (row + 1 < draft.length) button(item, "Row " + (row + 2), () => move(id, row + 1, null),
                            "Move " + name.textContent + " to row " + (row + 2));
                    }
                    item.addEventListener("dragstart", e => {
                        dragged = id;
                        e.dataTransfer.setData("text/plain", id);
                        e.dataTransfer.effectAllowed = "move";
                    });
                    item.addEventListener("dragend", () => { dragged = null; });
                    item.addEventListener("drop", e => {
                        if (!dragged) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const rect = item.getBoundingClientRect();
                        move(dragged, row, e.clientY > rect.top + rect.height / 2 ? ids[i + 1] : id);
                        dragged = null;
                    });
                    list.append(item);
                });
                section.append(label, list);
                lists.append(section);
            });
        }
        function openDialog() {
            if (dialog.open) return;
            draft = copy(saved);
            status.textContent = "";
            draw();
            const view = window.visualViewport?.height || window.innerHeight;
            const firstFree = Math.max(8, Math.ceil(top.getBoundingClientRect().bottom + 8));
            dialog.style.setProperty("--qs-panel-top", Math.min(firstFree, Math.max(8, view - 240)) + "px");
            dialog.show();
            dialog.querySelector("ol li")?.focus({preventScroll:true});
        }
        open.addEventListener("click", openDialog);
        top.addEventListener("keydown", event => {
            if (event.altKey && event.shiftKey && event.code === "KeyL") {
                event.preventDefault();
                openDialog();
            }
        });
        dialog.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            dialog.close();
        });
        dialog.addEventListener("close", () => { dragged = null; open.focus(); });
    }
    onUiLoaded(mount);
    onAfterUiUpdate(mount);
})();
