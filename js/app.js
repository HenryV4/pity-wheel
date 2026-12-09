import {
    WHEEL_PALETTE,
    defaultNoCumConfig,
    defaultCumConfig,
    defaultChastityTiers,
    defaultFailWeights,
    loadState,
    saveState
} from './config.js';

import {
    calcReducedChance,
    buildDynamicTimeTiers,
    getMainSectors,
    getNoCumSectors,
    getCumSectors,
    getChastitySectors,
    getFailSectors,
    drawWheel
} from './wheels.js';

let state = loadState();
let rotMain = 0;
let rotNoCum = 0;
let rotCum = 0;
let rotChastity = 0;
let rotFail = 0;
let isSpinning = false;
let confirmCallback = null;
let selectedCumOutcome = null;
let selectedChastityOutcome = null;
let selectedFailOutcome = null;

const mainCanvas = document.getElementById('mainWheelCanvas');
const mainCtx = mainCanvas.getContext('2d');
const noCumCanvas = document.getElementById('noCumWheelCanvas');
const noCumCtx = noCumCanvas.getContext('2d');
const cumCanvas = document.getElementById('cumWheelCanvas');
const cumCtx = cumCanvas.getContext('2d');
const chastityCanvas = document.getElementById('chastityWheelCanvas');
const chastityCtx = chastityCanvas.getContext('2d');
const failCanvas = document.getElementById('failWheelCanvas');
const failCtx = failCanvas.getContext('2d');

function showToast(text) {
    const toast = document.getElementById('toast');
    toast.textContent = text;
    toast.classList.remove('hidden');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.add('hidden'), 2200);
}

function openConfirm(title, message, onConfirm) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').textContent = message;
    confirmCallback = onConfirm;
    const modal = document.getElementById('confirmModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeConfirm() {
    const modal = document.getElementById('confirmModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    confirmCallback = null;
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str ?? '';
    return div.innerHTML;
}

// ACTIVE COUNT HELPERS (Guarantees at least 1 active option per sub-wheel)
function getActiveNoCumCount() {
    const builtInKeys = ['hand', 'masturbator', 'dildo', 'chastity', 'urethral'];
    let count = builtInKeys.reduce((acc, k) => acc + (state.noCumToys[k] ? 1 : 0), 0);
    count += (state.customNoCumItems || []).reduce((acc, item) => acc + (item.enabled ? 1 : 0), 0);
    return count;
}

function getActiveCumCount() {
    const builtInKeys = ['hand', 'timer', 'masturbator', 'dildo', 'urethral', 'postChastity'];
    let count = builtInKeys.reduce((acc, k) => acc + (state.cumToys[k] ? 1 : 0), 0);
    if (state.cumRuinedWeight > 0 && state.cumToys.ruined !== false) {
        count += 1;
    }
    count += (state.customCumItems || []).reduce((acc, item) => acc + (item.enabled ? 1 : 0), 0);
    return count;
}

function ensureAtLeastOneActive() {
    if (getActiveNoCumCount() < 1) {
        state.noCumToys.hand = true;
    }
    if (getActiveCumCount() < 1) {
        state.cumToys.hand = true;
    }
}

function runSpinAnimation({ canvasEl, ctxEl, sectors, getRot, setRot, btnEl, fontSize, onDone }) {
    if (isSpinning) return;
    isSpinning = true;
    if (btnEl) btnEl.disabled = true;

    const totalWeight = sectors.reduce((s, x) => s + x.weight, 0);
    const roll = Math.random() * totalWeight;

    let acc = 0;
    let chosen = sectors[0];
    let startR = 0;
    let spanR = 0;

    for (const s of sectors) {
        const sR = acc / totalWeight;
        acc += s.weight;
        const eR = acc / totalWeight;
        if (roll <= acc) {
            chosen = s;
            startR = sR;
            spanR = eR - sR;
            break;
        }
    }

    const twoPi = Math.PI * 2;
    const startArc = startR * twoPi;
    const spanArc = spanR * twoPi;
    const margin = Math.min(0.03, spanArc * 0.15);
    const targetOffset = startArc + margin + Math.random() * Math.max(0.002, spanArc - margin * 2);

    const startRot = getRot();
    const desiredMod = (twoPi - (targetOffset % twoPi)) % twoPi;
    const currentMod = ((startRot % twoPi) + twoPi) % twoPi;
    let delta = desiredMod - currentMod;
    if (delta <= 0) delta += twoPi;

    const totalTarget = startRot + (5 + Math.floor(Math.random() * 3)) * twoPi + delta;
    const duration = 3200;
    const startTime = performance.now();

    function animate(now) {
        const progress = Math.min(1, (now - startTime) / duration);
        const ease = 1 - Math.pow(1 - progress, 4);
        const cur = startRot + (totalTarget - startRot) * ease;
        setRot(cur);
        drawWheel(canvasEl, ctxEl, sectors, cur, fontSize);

        if (progress < 1) {
            requestAnimationFrame(animate);
        } else {
            setRot(totalTarget % twoPi);
            isSpinning = false;
            if (btnEl) btnEl.disabled = false;
            onDone(chosen);
        }
    }

    requestAnimationFrame(animate);
}

// 1. MAIN WHEEL SPIN
document.getElementById('spinMainBtn').addEventListener('click', () => {
    if (state.pendingTask || state.pendingSubWheel) return;
    runSpinAnimation({
        canvasEl: mainCanvas,
        ctxEl: mainCtx,
        sectors: getMainSectors(state),
        getRot: () => rotMain,
        setRot: v => { rotMain = v; },
        btnEl: document.getElementById('spinMainBtn'),
        fontSize: 12,
        onDone: chosen => {
            state.totalSpins += 1;
            state.pendingSubWheel = chosen.id;
            saveState(state);
            updateUI();
        }
    });
});

// 2. NO CUM SUB-WHEEL SPIN
document.getElementById('spinNoCumBtn').addEventListener('click', () => {
    runSpinAnimation({
        canvasEl: noCumCanvas,
        ctxEl: noCumCtx,
        sectors: getNoCumSectors(state),
        getRot: () => rotNoCum,
        setRot: v => { rotNoCum = v; },
        btnEl: document.getElementById('spinNoCumBtn'),
        fontSize: 10,
        onDone: chosen => {
            if (chosen.isChastityTrigger) {
                state.pendingSubWheel = 'chastity_nocum';
            } else {
                state.pendingSubWheel = null;
                state.pendingTask = {
                    id: chosen.id,
                    badge: 'Active No-Cum Session',
                    title: chosen.title,
                    desc: chosen.desc,
                    bonus: chosen.bonus,
                    isPenaltyLock: false
                };
                closeAllModals();
            }
            saveState(state);
            updateUI();
        }
    });
});

// 3. CUM SUB-WHEEL SPIN
document.getElementById('spinCumBtn').addEventListener('click', () => {
    runSpinAnimation({
        canvasEl: cumCanvas,
        ctxEl: cumCtx,
        sectors: getCumSectors(state),
        getRot: () => rotCum,
        setRot: v => { rotCum = v; },
        btnEl: document.getElementById('spinCumBtn'),
        fontSize: 10,
        onDone: chosen => {
            selectedCumOutcome = chosen;
            document.getElementById('spinCumBtn').disabled = true;
            document.getElementById('cumResultTitle').textContent = chosen.title;
            document.getElementById('cumResultTitle').style.color = chosen.color;
            document.getElementById('cumResultDesc').textContent = chosen.desc;
            document.getElementById('confirmCumBtn').textContent =
                chosen.resetType === 'full_chastity' ? 'Spin Chastity Lock Wheel →' : 'Complete Cycle';
            document.getElementById('cumResultBox').classList.remove('hidden');
        }
    });
});

document.getElementById('confirmCumBtn').addEventListener('click', () => {
    if (!selectedCumOutcome) return;
    const usedChance = state.currentCumChance;
    const prevStreak = state.streak;

    if (selectedCumOutcome.resetType === 'full_chastity') {
        state.pendingCumContext = { usedChance, prevStreak };
        state.pendingSubWheel = 'chastity_cum';
        selectedCumOutcome = null;
        saveState(state);
        updateUI();
        return;
    }

    if (selectedCumOutcome.resetType === 'full') {
        state.currentCumChance = state.baseChance;
        state.streak = 0;
        state.lastFullTimestamp = Date.now();
        addHistoryEntry({
            title: `${selectedCumOutcome.title} (${prevStreak} sessions)`,
            tag: `Hit at ${usedChance}% → Reset to ${state.baseChance}%`,
            type: 'cum'
        });
    } else {
        const nextChance = calcReducedChance(state, state.currentCumChance);
        state.currentCumChance = nextChance;
        addHistoryEntry({
            title: `${selectedCumOutcome.title}`,
            tag: `Hit at ${usedChance}% → Kept ${nextChance}%`,
            type: 'fail'
        });
    }

    state.pendingSubWheel = null;
    selectedCumOutcome = null;
    closeAllModals();
    saveState(state);
    updateUI();
});

// 4. CHASTITY DURATION WHEEL SPIN
document.getElementById('spinChastityBtn').addEventListener('click', () => {
    const mode = state.pendingSubWheel === 'chastity_cum'
        ? 'cum'
        : state.pendingSubWheel === 'chastity_penalty'
            ? 'penalty'
            : 'nocum';

    runSpinAnimation({
        canvasEl: chastityCanvas,
        ctxEl: chastityCtx,
        sectors: getChastitySectors(state, mode),
        getRot: () => rotChastity,
        setRot: v => { rotChastity = v; },
        btnEl: document.getElementById('spinChastityBtn'),
        fontSize: 11,
        onDone: chosen => {
            selectedChastityOutcome = chosen;
            document.getElementById('spinChastityBtn').disabled = true;
            document.getElementById('chastityResultTitle').textContent = chosen.title;
            document.getElementById('chastityResultDesc').textContent = chosen.desc;
            document.getElementById('confirmChastityBtn').textContent =
                mode === 'cum'
                    ? `Release & Lock for ${chosen.hours}h`
                    : mode === 'penalty'
                        ? `Accept ${chosen.hours}h Penalty Lockup`
                        : `Start ${chosen.hours}h Lockup (+${chosen.bonus}%)`;
            document.getElementById('chastityResultBox').classList.remove('hidden');
        }
    });
});

document.getElementById('confirmChastityBtn').addEventListener('click', () => {
    if (!selectedChastityOutcome) return;
    const mode = state.pendingSubWheel;

    if (mode === 'chastity_cum') {
        const ctxData = state.pendingCumContext || { usedChance: state.currentCumChance, prevStreak: state.streak };
        state.currentCumChance = state.baseChance;
        state.streak = 0;
        state.lastFullTimestamp = Date.now();

        addHistoryEntry({
            title: `🔒 Free Release + ${selectedChastityOutcome.hours}h Chastity (${ctxData.prevStreak} sessions)`,
            tag: `Hit at ${ctxData.usedChance}% → Reset to ${state.baseChance}%`,
            type: 'cum'
        });

        state.pendingCumContext = null;
        state.pendingSubWheel = null;
        selectedChastityOutcome = null;
        closeAllModals();
        saveState(state);
        updateUI();
        showToast(`Cycle complete! Lock up for ${selectedChastityOutcome.hours} hours.`);
    } else if (mode === 'chastity_penalty') {
        const oldChance = state.currentCumChance;
        const nextChance = calcReducedChance(state, oldChance);
        state.currentCumChance = nextChance;
        state.streak += 1;

        addHistoryEntry({
            title: `💦 Slip → 🔒 ${selectedChastityOutcome.hours}h Penalty Lock`,
            tag: `${oldChance}% → ${nextChance}%`,
            type: 'fail'
        });

        state.pendingTask = {
            id: `penalty_chastity_${selectedChastityOutcome.hours}`,
            badge: 'Penalty Chastity Lockup',
            title: `🔒 Penalty Lock · ${selectedChastityOutcome.hours} hrs`,
            desc: `Serving ${selectedChastityOutcome.hours} hours in chastity for losing control. Mark unlocked once your time is up.`,
            bonus: 0,
            isPenaltyLock: true
        };

        state.failedTaskTitle = null;
        state.pendingSubWheel = null;
        selectedChastityOutcome = null;
        closeAllModals();
        saveState(state);
        updateUI();
    } else {
        state.pendingTask = {
            id: `chastity_${selectedChastityOutcome.hours}`,
            badge: 'Active Chastity Lockup',
            title: `🔒 Chastity Lock · ${selectedChastityOutcome.hours} hrs`,
            desc: `Stay locked in chastity for ${selectedChastityOutcome.hours} hours with zero touching before your next spin.`,
            bonus: selectedChastityOutcome.bonus,
            isPenaltyLock: false
        };
        state.pendingSubWheel = null;
        selectedChastityOutcome = null;
        closeAllModals();
        saveState(state);
        updateUI();
    }
});

// 5. SLIP CONSEQUENCE WHEEL SPIN
document.getElementById('spinFailBtn').addEventListener('click', () => {
    runSpinAnimation({
        canvasEl: failCanvas,
        ctxEl: failCtx,
        sectors: getFailSectors(state),
        getRot: () => rotFail,
        setRot: v => { rotFail = v; },
        btnEl: document.getElementById('spinFailBtn'),
        fontSize: 11,
        onDone: chosen => {
            selectedFailOutcome = chosen;
            document.getElementById('spinFailBtn').disabled = true;
            document.getElementById('failResultTitle').textContent = chosen.title;
            document.getElementById('failResultTitle').style.color = chosen.color;
            document.getElementById('failResultDesc').textContent = chosen.desc;
            document.getElementById('confirmFailOutcomeBtn').textContent =
                chosen.id === 'chastity_penalty' ? 'Spin Chastity Duration Wheel →' : 'Accept Outcome';
            document.getElementById('failResultBox').classList.remove('hidden');
        }
    });
});

document.getElementById('confirmFailOutcomeBtn').addEventListener('click', () => {
    if (!selectedFailOutcome) return;
    const outcome = selectedFailOutcome;
    const oldChance = state.currentCumChance;
    const taskName = state.failedTaskTitle || 'Edging Session';

    if (outcome.id === 'chastity_penalty') {
        state.pendingSubWheel = 'chastity_penalty';
        selectedFailOutcome = null;
        saveState(state);
        updateUI();
        return;
    }

    if (outcome.id === 'wipeout') {
        state.currentCumChance = state.baseChance;
        state.streak += 1;
        addHistoryEntry({
            title: `💦 Slip (${taskName}) → 💀 Wipeout`,
            tag: `${oldChance}% → Reset to ${state.baseChance}%`,
            type: 'fail'
        });
        showToast(`Hard Wipeout! Cum chance reset to ${state.baseChance}%`);
    } else if (outcome.id === 'mercy') {
        state.streak += 1;
        addHistoryEntry({
            title: `💦 Slip (${taskName}) → 🍀 Mercy`,
            tag: `Kept ${oldChance}% (+0%)`,
            type: 'success'
        });
        showToast(`Mercy granted! Cum chance stayed at ${oldChance}%`);
    }

    state.failedTaskTitle = null;
    state.pendingSubWheel = null;
    selectedFailOutcome = null;
    closeAllModals();
    saveState(state);
    updateUI();
});

// JACKASSPOT CONFIRM
document.getElementById('confirmJackassBtn').addEventListener('click', () => {
    const usedChance = state.currentCumChance;
    const nextChance = calcReducedChance(state, state.currentCumChance);
    state.currentCumChance = nextChance;
    state.streak += 1;
    state.pendingSubWheel = null;

    addHistoryEntry({
        title: '💀 JACKASSPOT (Wipeout)',
        tag: `${usedChance}% → ${nextChance}%`,
        type: 'fail'
    });

    closeAllModals();
    saveState(state);
    updateUI();
    showToast(`Jackasspot! Cum chance dropped to ${nextChance}%`);
});

// TASK COMPLETION / FAILURE
document.getElementById('completeTaskBtn').addEventListener('click', () => {
    if (!state.pendingTask) return;
    const task = state.pendingTask;

    if (task.isPenaltyLock) {
        addHistoryEntry({
            title: `🔓 Served: ${task.title}`,
            tag: `Unlocked (${state.currentCumChance}%)`,
            type: 'success'
        });
        state.pendingTask = null;
        saveState(state);
        updateUI();
        showToast('Penalty lockup served! Ready to spin again.');
        return;
    }

    const oldChance = state.currentCumChance;
    const maxCum = 100 - state.jackassChance;
    state.currentCumChance = Math.min(maxCum, state.currentCumChance + task.bonus);
    state.streak += 1;

    addHistoryEntry({
        title: `✅ ${task.title}`,
        tag: `+${state.currentCumChance - oldChance}% → ${state.currentCumChance}%`,
        type: 'success'
    });

    state.pendingTask = null;
    saveState(state);
    updateUI();
    showToast(`Completed! Cum chance is now ${state.currentCumChance}%`);
});

document.getElementById('failTaskBtn').addEventListener('click', () => {
    if (!state.pendingTask) return;
    state.failedTaskTitle = state.pendingTask.title;
    state.pendingTask = null;
    state.pendingSubWheel = 'fail_wheel';
    saveState(state);
    updateUI();
});

function closeAllModals() {
    ['noCumModal', 'cumModal', 'chastityModal', 'failModal', 'jackassModal'].forEach(id => {
        const el = document.getElementById(id);
        el.classList.add('hidden');
        el.classList.remove('flex');
    });
}

function openSubWheelModal(type) {
    closeAllModals();
    ensureAtLeastOneActive();
    if (type === 'nocum') {
        const modal = document.getElementById('noCumModal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        document.getElementById('spinNoCumBtn').disabled = false;
        updateTimeFormulaLabel();
        renderNoCumToyButtons();
        drawWheel(noCumCanvas, noCumCtx, getNoCumSectors(state), rotNoCum, 10);
    } else if (type === 'cum') {
        const modal = document.getElementById('cumModal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        document.getElementById('cumResultBox').classList.add('hidden');
        document.getElementById('spinCumBtn').disabled = false;
        renderCumToyButtons();
        drawWheel(cumCanvas, cumCtx, getCumSectors(state), rotCum, 10);
    } else if (type === 'chastity_nocum' || type === 'chastity_cum' || type === 'chastity_penalty') {
        const mode = type === 'chastity_cum' ? 'cum' : type === 'chastity_penalty' ? 'penalty' : 'nocum';
        const modal = document.getElementById('chastityModal');
        document.getElementById('chastityContextBadge').textContent =
            mode === 'cum'
                ? 'POST-RELEASE LOCKUP'
                : mode === 'penalty'
                    ? 'SLIP PUNISHMENT LOCKUP'
                    : 'NO-CUM CHASTITY SENTENCE';
        document.getElementById('chastitySubtitle').textContent =
            mode === 'cum'
                ? 'Spin to see how long you lock up after cumming'
                : mode === 'penalty'
                    ? 'Spin to see your penalty chastity duration'
                    : 'Spin to determine your chastity lockup duration';
        document.getElementById('chastityResultBox').classList.add('hidden');
        document.getElementById('spinChastityBtn').disabled = false;
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        drawWheel(chastityCanvas, chastityCtx, getChastitySectors(state, mode), rotChastity, 11);
    } else if (type === 'fail_wheel') {
        const modal = document.getElementById('failModal');
        document.getElementById('failResultBox').classList.add('hidden');
        document.getElementById('spinFailBtn').disabled = false;
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        drawWheel(failCanvas, failCtx, getFailSectors(state), rotFail, 11);
    } else if (type === 'jackass') {
        const modal = document.getElementById('jackassModal');
        const nextChance = calcReducedChance(state, state.currentCumChance);
        document.getElementById('jackassDesc').textContent =
            `You hit the wipeout wedge! Release is denied, and your Cum chance drops from ${state.currentCumChance}% to ${nextChance}%.`;
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }
}

function updateTimeFormulaLabel() {
    const tiers = buildDynamicTimeTiers(state.minMinutes, state.maxMinutes);
    const minT = tiers[0].mins;
    const maxT = tiers[tiers.length - 1].mins;
    const label = document.getElementById('formulaSummaryLabel');
    label.textContent = minT === maxT
        ? `${minT}m session (fixed duration)`
        : `${minT}m – ${maxT}m in 2m steps (${tiers.length} tiers, ${minT}m highest odds)`;
}

function renderNoCumToyButtons() {
    const grid = document.getElementById('noCumToysGrid');
    const builtInToys = [
        { key: 'hand', icon: '✋', label: 'Hand' },
        { key: 'masturbator', icon: '🔦', label: 'Masturbator' },
        { key: 'dildo', icon: '🍆', label: 'Dildo' },
        { key: 'chastity', icon: '🔒', label: 'Chastity' },
        { key: 'urethral', icon: '🧪', label: 'Urethral' }
    ];

    const builtInHtml = builtInToys.map(t => {
        const active = !!state.noCumToys[t.key];
        const cls = active
            ? 'border-blue-400/70 bg-blue-500/20 text-blue-200 font-bold'
            : 'border-slate-800 bg-slate-950/70 text-slate-500 font-medium';
        return `
            <button type="button" data-nocum-toy="${t.key}" class="nocum-toy-btn px-2.5 py-1.5 rounded-xl border text-[11px] transition flex items-center gap-1.5 ${cls}">
                <span>${t.icon}</span><span class="truncate">${t.label}</span>
            </button>
        `;
    }).join('');

    const customHtml = (state.customNoCumItems || []).map(item => {
        const active = !!item.enabled;
        const cls = active
            ? 'border-sky-400/70 bg-sky-500/20 text-sky-200 font-bold'
            : 'border-slate-800 bg-slate-950/70 text-slate-500 font-medium';
        return `
            <button type="button" data-custom-nocum-id="${item.id}" class="custom-nocum-toy-btn px-2.5 py-1.5 rounded-xl border text-[11px] transition flex items-center gap-1.5 ${cls}">
                <span>✨</span><span class="truncate">${escapeHtml(item.name || 'Custom')}</span>
            </button>
        `;
    }).join('');

    grid.innerHTML = builtInHtml + customHtml;
}

function renderCumToyButtons() {
    const grid = document.getElementById('cumToysGrid');
    const sec = state.sprintSeconds || 20;

    const builtInFinales = [
        { key: 'hand', icon: '🏆', label: 'Full · Hand' },
        { key: 'timer', icon: '⏱️', label: `Sprint ${sec}s` },
        { key: 'masturbator', icon: '🔦', label: 'Masturbator' },
        { key: 'dildo', icon: '🍆', label: 'Dildo' },
        { key: 'urethral', icon: '🧪', label: 'Urethral' },
        { key: 'postChastity', icon: '🔒', label: 'Any + Lock' }
    ];

    if (state.cumRuinedWeight > 0) {
        builtInFinales.push({ key: 'ruined', icon: '💔', label: 'Ruined' });
    }

    const builtInHtml = builtInFinales.map(t => {
        const active = t.key === 'ruined' ? state.cumToys.ruined !== false : !!state.cumToys[t.key];
        const cls = active
            ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 font-bold'
            : 'border-slate-800 bg-slate-950/70 text-slate-500 font-medium';
        return `
            <button type="button" data-cum-toy="${t.key}" class="cum-toy-btn px-2.5 py-1.5 rounded-xl border text-[11px] transition flex items-center gap-1.5 ${cls}">
                <span>${t.icon}</span><span class="truncate">${t.label}</span>
            </button>
        `;
    }).join('');

    const customHtml = (state.customCumItems || []).map(item => {
        const active = !!item.enabled;
        const cls = active
            ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200 font-bold'
            : 'border-slate-800 bg-slate-950/70 text-slate-500 font-medium';
        return `
            <button type="button" data-custom-cum-id="${item.id}" class="custom-cum-toy-btn px-2.5 py-1.5 rounded-xl border text-[11px] transition flex items-center gap-1.5 ${cls}">
                <span>✨</span><span class="truncate">${escapeHtml(item.name || 'Custom Finale')}</span>
            </button>
        `;
    }).join('');

    grid.innerHTML = builtInHtml + customHtml;
}

function addHistoryEntry({ title, tag, type }) {
    const nowStr = new Date().toLocaleString('en-US', {
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
    state.history.unshift({ time: nowStr, title, tag, type });
    if (state.history.length > 40) state.history = state.history.slice(0, 40);
}

function renderSettingsPanels() {
    // 2. NO CUM Settings (built-in + custom)
    const noCumContainer = document.getElementById('noCumSettingsContainer');
    const noCumKeys = ['hand', 'masturbator', 'dildo', 'chastity', 'urethral'];
    const builtInNoCumHtml = noCumKeys.map(key => {
        const cfg = state.noCumConfig[key];
        const durationBadge = key === 'chastity' ? '4th Wheel' : 'Min..Max';
        return `
            <div class="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5">
                <div class="flex items-center justify-between mb-1.5">
                    <span class="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                        <span class="w-2.5 h-2.5 rounded-full inline-block" style="background-color: ${cfg.color}"></span>
                        ${escapeHtml(cfg.name)}
                    </span>
                    <span class="text-[10px] font-semibold text-slate-500">${durationBadge}</span>
                </div>
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <label class="block text-[9px] uppercase text-slate-400 mb-0.5">Base Bonus (+%)</label>
                        <input type="number" data-group="nocum" data-key="${key}" data-field="baseBonus" min="1" max="100" value="${cfg.baseBonus}"
                            class="cfg-input w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-emerald-400 focus:outline-none">
                    </div>
                    <div>
                        <label class="block text-[9px] uppercase text-slate-400 mb-0.5">Category Wt (1-10)</label>
                        <input type="number" data-group="nocum" data-key="${key}" data-field="weight" min="1" max="10" value="${cfg.weight}"
                            class="cfg-input w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-amber-300 focus:outline-none">
                    </div>
                </div>
            </div>
        `;
    }).join('');

    const customNoCumHtml = (state.customNoCumItems || []).map((item, idx) => `
        <div class="bg-slate-900/90 border border-blue-500/30 rounded-xl p-2.5 flex flex-col gap-2">
            <div class="flex items-center gap-1.5">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${item.color}"></span>
                <input type="text" data-custom-nocum-idx="${idx}" data-field="name" value="${escapeHtml(item.name)}" placeholder="Activity / Toy name"
                    class="custom-nocum-input flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-blue-200 focus:outline-none">
                <button type="button" data-remove-nocum-idx="${idx}" title="Remove activity"
                    class="remove-nocum-btn h-[26px] w-[26px] shrink-0 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-800/50 text-rose-300 text-xs font-bold flex items-center justify-center transition">
                    ✕
                </button>
            </div>
            <div class="grid grid-cols-2 gap-2">
                <div>
                    <label class="block text-[9px] uppercase text-slate-400 mb-0.5">Base Bonus (+%)</label>
                    <input type="number" data-custom-nocum-idx="${idx}" data-field="baseBonus" min="1" max="100" value="${item.baseBonus}"
                        class="custom-nocum-input w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-emerald-400 focus:outline-none">
                </div>
                <div>
                    <label class="block text-[9px] uppercase text-slate-400 mb-0.5">Category Wt (1-10)</label>
                    <input type="number" data-custom-nocum-idx="${idx}" data-field="weight" min="1" max="10" value="${item.weight}"
                        class="custom-nocum-input w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-amber-300 focus:outline-none">
                </div>
            </div>
        </div>
    `).join('');

    noCumContainer.innerHTML = builtInNoCumHtml + customNoCumHtml;

    // 3. CUM Finale Settings (built-in + custom)
    const cumContainer = document.getElementById('cumSettingsContainer');
    const cumKeys = ['hand', 'timer', 'masturbator', 'dildo', 'urethral', 'postChastity'];
    const builtInCumHtml = cumKeys.map(key => {
        const cfg = state.cumConfig[key];
        return `
            <div class="flex items-center justify-between bg-slate-900/90 border border-slate-800 rounded-xl px-2.5 py-2">
                <span class="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                    <span class="w-2.5 h-2.5 rounded-full inline-block" style="background-color: ${cfg.color}"></span>
                    ${escapeHtml(cfg.name)}
                </span>
                <div class="flex items-center gap-1.5">
                    <span class="text-[10px] text-slate-400">Wt:</span>
                    <input type="number" data-group="cum" data-key="${key}" data-field="weight" min="1" max="10" value="${cfg.weight}"
                        class="cfg-input w-14 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-amber-300 text-center focus:outline-none">
                </div>
            </div>
        `;
    }).join('');

    const customCumHtml = (state.customCumItems || []).map((item, idx) => `
        <div class="bg-slate-900/90 border border-emerald-500/30 rounded-xl p-2.5 flex flex-col gap-2">
            <div class="flex items-center gap-1.5">
                <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${item.color}"></span>
                <input type="text" data-custom-cum-idx="${idx}" data-field="name" value="${escapeHtml(item.name)}" placeholder="Finale title"
                    class="custom-cum-input flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-emerald-200 focus:outline-none">
                <div class="flex items-center gap-1">
                    <span class="text-[9px] text-slate-400">Wt:</span>
                    <input type="number" data-custom-cum-idx="${idx}" data-field="weight" min="1" max="10" value="${item.weight}"
                        class="custom-cum-input w-12 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1 text-xs font-bold text-amber-300 text-center focus:outline-none">
                </div>
                <button type="button" data-remove-cum-idx="${idx}" title="Remove finale"
                    class="remove-cum-btn h-[26px] w-[26px] shrink-0 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-800/50 text-rose-300 text-xs font-bold flex items-center justify-center transition">
                    ✕
                </button>
            </div>
            <input type="text" data-custom-cum-idx="${idx}" data-field="desc" value="${escapeHtml(item.desc)}" placeholder="Instructions shown when landed..."
                class="custom-cum-input w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-300 focus:outline-none">
        </div>
    `).join('');

    cumContainer.innerHTML = builtInCumHtml + customCumHtml;

    // 4. CHASTITY Tiers Settings
    const chastityContainer = document.getElementById('chastitySettingsContainer');
    const canDeleteChastity = state.chastityTiers.length > 1;
    chastityContainer.innerHTML = state.chastityTiers.map((tier, idx) => `
        <div class="flex items-end gap-1.5 bg-slate-900/90 border border-slate-800 rounded-xl p-2">
            <div class="flex-1 grid grid-cols-3 gap-1.5">
                <div>
                    <label class="block text-[9px] uppercase text-slate-400 mb-0.5 flex items-center gap-1">
                        <span class="w-2 h-2 rounded-full inline-block" style="background-color: ${tier.color}"></span>
                        Hours
                    </label>
                    <input type="number" data-chastity-idx="${idx}" data-field="hours" min="1" max="720" value="${tier.hours}"
                        class="chastity-cfg-input w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-teal-300 focus:outline-none">
                </div>
                <div>
                    <label class="block text-[9px] uppercase text-slate-400 mb-0.5">Bonus (+%)</label>
                    <input type="number" data-chastity-idx="${idx}" data-field="bonus" min="0" max="100" value="${tier.bonus}"
                        class="chastity-cfg-input w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-emerald-400 focus:outline-none">
                </div>
                <div>
                    <label class="block text-[9px] uppercase text-slate-400 mb-0.5">Weight</label>
                    <input type="number" data-chastity-idx="${idx}" data-field="weight" min="1" max="10" value="${tier.weight}"
                        class="chastity-cfg-input w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-amber-300 focus:outline-none">
                </div>
            </div>
            ${canDeleteChastity ? `
                <button type="button" data-remove-chastity-idx="${idx}" title="Remove tier"
                    class="remove-chastity-btn h-[26px] w-[26px] shrink-0 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-800/50 text-rose-300 text-xs font-bold flex items-center justify-center transition">
                    ✕
                </button>
            ` : ''}
        </div>
    `).join('');
}

function renderHistory() {
    const list = document.getElementById('historyList');
    if (!state.history.length) {
        list.innerHTML = '<p class="text-xs text-slate-500 text-center py-6">No spins recorded yet</p>';
        return;
    }

    list.innerHTML = state.history.map(item => {
        let borderClass = 'border-slate-800';
        let titleClass = 'text-slate-200';
        if (item.type === 'cum') {
            borderClass = 'border-amber-500/50 bg-amber-500/5';
            titleClass = 'text-amber-300';
        } else if (item.type === 'fail') {
            borderClass = 'border-rose-500/40 bg-rose-500/5';
            titleClass = 'text-rose-300';
        }

        return `
            <div class="flex items-center justify-between bg-slate-950/70 border ${borderClass} rounded-xl px-3 py-2 gap-2">
                <div class="min-w-0">
                    <p class="text-xs font-bold ${titleClass} truncate">${escapeHtml(item.title)}</p>
                    <span class="text-[10px] text-slate-500">${item.time}</span>
                </div>
                <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-900 text-slate-300 border border-slate-800 shrink-0">
                    ${escapeHtml(item.tag)}
                </span>
            </div>
        `;
    }).join('');
}

function updateUI() {
    ensureAtLeastOneActive();

    const cumPct = Math.min(100, Math.max(0, state.currentCumChance));
    const rem = Math.max(0, 100 - cumPct);
    const jackassPct = Math.min(rem, Math.max(0, state.jackassChance));
    const noCumPct = Math.max(0, rem - jackassPct);

    document.getElementById('statCumPct').textContent = `${cumPct}%`;
    document.getElementById('statNoCumPct').textContent = `${noCumPct}%`;
    document.getElementById('statJackassPct').textContent = `${jackassPct}%`;

    document.getElementById('barCum').style.width = `${cumPct}%`;
    document.getElementById('barNoCum').style.width = `${noCumPct}%`;
    document.getElementById('barJackass').style.width = `${jackassPct}%`;

    const daysPassed = Math.max(0, Math.floor((Date.now() - state.lastFullTimestamp) / (1000 * 60 * 60 * 24)));
    document.getElementById('daysBadge').textContent = daysPassed;
    document.getElementById('streakBadge').textContent = state.streak;
    document.getElementById('totalSpinsCount').textContent = state.totalSpins;

    const minMinInp = document.getElementById('minMinutesInput');
    if (document.activeElement !== minMinInp) {
        minMinInp.value = state.minMinutes || 3;
    }
    const maxMinInp = document.getElementById('maxMinutesInput');
    if (document.activeElement !== maxMinInp) {
        maxMinInp.value = state.maxMinutes || 15;
    }
    updateTimeFormulaLabel();
    renderNoCumToyButtons();
    renderCumToyButtons();

    const failToggleBtn = document.getElementById('failChastityToggleBtn');
    const failStatusTxt = document.getElementById('failChastityStatusText');
    if (state.failChastityAvailable) {
        failToggleBtn.className = 'w-full mb-4 px-3.5 py-2.5 rounded-2xl border border-teal-400/70 bg-teal-500/15 text-teal-200 text-xs font-extrabold transition flex items-center justify-between';
        failStatusTxt.className = 'text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md bg-teal-500/30 text-teal-100';
        failStatusTxt.textContent = 'YES (3 Sectors)';
    } else {
        failToggleBtn.className = 'w-full mb-4 px-3.5 py-2.5 rounded-2xl border border-slate-800 bg-slate-950/70 text-slate-400 text-xs font-bold transition flex items-center justify-between';
        failStatusTxt.className = 'text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-800 text-slate-400';
        failStatusTxt.textContent = 'NO (2 Sectors)';
    }

    const taskCard = document.getElementById('pendingTaskCard');
    const wheelSection = document.getElementById('mainWheelSection');
    const actionsGrid = document.getElementById('pendingActionsGrid');
    const completeBtn = document.getElementById('completeTaskBtn');
    const failBtn = document.getElementById('failTaskBtn');

    if (state.pendingTask) {
        taskCard.classList.remove('hidden');
        wheelSection.classList.add('opacity-40', 'pointer-events-none');
        document.getElementById('pendingTaskBadge').textContent = state.pendingTask.badge || 'Active No-Cum Session';
        document.getElementById('pendingTitle').textContent = state.pendingTask.title;
        document.getElementById('pendingDesc').textContent = state.pendingTask.desc;

        if (state.pendingTask.isPenaltyLock) {
            taskCard.className = 'bg-gradient-to-br from-slate-900 to-slate-850 border-2 border-teal-500/50 rounded-2xl p-4 shadow-xl animate-pop-in';
            document.getElementById('pendingTaskBadge').className = 'inline-block text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-teal-500/20 text-teal-300 mb-1';
            document.getElementById('pendingRewardBadge').textContent = 'Penalty';
            document.getElementById('pendingRewardBadge').className = 'text-xs font-extrabold px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 shrink-0';
            actionsGrid.className = 'grid grid-cols-1';
            failBtn.classList.add('hidden');
            completeBtn.textContent = '🔓 Lockup Complete (Ready to Spin)';
        } else {
            taskCard.className = 'bg-gradient-to-br from-slate-900 to-slate-850 border-2 border-blue-500/50 rounded-2xl p-4 shadow-xl animate-pop-in';
            document.getElementById('pendingTaskBadge').className = 'inline-block text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 mb-1';
            document.getElementById('pendingRewardBadge').textContent = `+${state.pendingTask.bonus}%`;
            document.getElementById('pendingRewardBadge').className = 'text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0';
            actionsGrid.className = 'grid grid-cols-2 gap-2.5';
            failBtn.classList.remove('hidden');
            completeBtn.textContent = '✅ Completed (Held It)';
        }
    } else {
        taskCard.classList.add('hidden');
        wheelSection.classList.remove('opacity-40', 'pointer-events-none');
    }

    document.getElementById('baseChanceInput').value = state.baseChance;
    document.getElementById('jackassChanceInput').value = state.jackassChance;
    document.getElementById('failKeepRatioInput').value = String(state.failKeepRatio);
    document.getElementById('sprintSecondsInput').value = state.sprintSeconds;
    document.getElementById('cumRuinedWeightInput').value = state.cumRuinedWeight;
    document.getElementById('failChastityWtInput').value = state.failWeights.chastity;
    document.getElementById('failWipeoutWtInput').value = state.failWeights.wipeout;
    document.getElementById('failMercyWtInput').value = state.failWeights.mercy;
    renderSettingsPanels();

    renderHistory();
    drawWheel(mainCanvas, mainCtx, getMainSectors(state), rotMain, 12);

    if (state.pendingSubWheel) {
        openSubWheelModal(state.pendingSubWheel);
    }
}

// SYNC HELPERS BEFORE ADDING/REMOVING ROWS
function syncAllDynamicInputsFromDOM() {
    document.querySelectorAll('.cfg-input').forEach(inp => {
        const group = inp.dataset.group;
        const key = inp.dataset.key;
        const field = inp.dataset.field;
        let val = parseInt(inp.value, 10);
        if (isNaN(val) || val < 1) val = 1;
        if (field === 'weight' && val > 10) val = 10;
        if (field === 'baseBonus' && val > 100) val = 100;
        if (group === 'nocum') state.noCumConfig[key][field] = val;
        if (group === 'cum') state.cumConfig[key][field] = val;
    });

    document.querySelectorAll('.custom-nocum-input').forEach(inp => {
        const idx = parseInt(inp.dataset.customNocumIdx, 10);
        const field = inp.dataset.field;
        const item = state.customNoCumItems[idx];
        if (!item) return;
        if (field === 'name') {
            item.name = inp.value.trim() || 'Custom Activity';
        } else {
            let val = parseInt(inp.value, 10);
            if (isNaN(val) || val < 1) val = 1;
            if (field === 'weight' && val > 10) val = 10;
            if (field === 'baseBonus' && val > 100) val = 100;
            item[field] = val;
        }
    });

    document.querySelectorAll('.custom-cum-input').forEach(inp => {
        const idx = parseInt(inp.dataset.customCumIdx, 10);
        const field = inp.dataset.field;
        const item = state.customCumItems[idx];
        if (!item) return;
        if (field === 'name') {
            item.name = inp.value.trim() || 'Custom Finale';
        } else if (field === 'desc') {
            item.desc = inp.value.trim();
        } else if (field === 'weight') {
            let val = parseInt(inp.value, 10);
            if (isNaN(val) || val < 1) val = 1;
            if (val > 10) val = 10;
            item.weight = val;
        }
    });

    document.querySelectorAll('.chastity-cfg-input').forEach(inp => {
        const idx = parseInt(inp.dataset.chastityIdx, 10);
        const field = inp.dataset.field;
        let val = parseInt(inp.value, 10);
        if (isNaN(val)) val = field === 'bonus' ? 0 : 1;
        if (field === 'weight') val = Math.min(10, Math.max(1, val));
        if (field === 'bonus') val = Math.min(100, Math.max(0, val));
        if (field === 'hours') val = Math.min(720, Math.max(1, val));
        if (state.chastityTiers[idx]) state.chastityTiers[idx][field] = val;
    });
}

// DYNAMIC ADD / REMOVE HANDLERS
document.getElementById('addNoCumItemBtn').addEventListener('click', () => {
    syncAllDynamicInputsFromDOM();
    const count = state.customNoCumItems.length + 1;
    const color = WHEEL_PALETTE[(count + 2) % WHEEL_PALETTE.length];
    state.customNoCumItems.push({
        id: `nc_custom_${Date.now()}`,
        name: `Custom Toy #${count}`,
        baseBonus: 15,
        weight: 3,
        enabled: true,
        color
    });
    saveState(state);
    renderSettingsPanels();
    showToast('Added custom No-Cum activity');
});

document.getElementById('noCumSettingsContainer').addEventListener('click', (e) => {
    const btn = e.target.closest('.remove-nocum-btn');
    if (!btn) return;
    syncAllDynamicInputsFromDOM();
    const idx = parseInt(btn.dataset.removeNocumIdx, 10);
    state.customNoCumItems.splice(idx, 1);
    ensureAtLeastOneActive();
    saveState(state);
    renderSettingsPanels();
    showToast('Activity removed');
});

document.getElementById('addCumItemBtn').addEventListener('click', () => {
    syncAllDynamicInputsFromDOM();
    const count = state.customCumItems.length + 1;
    const color = WHEEL_PALETTE[(count + 5) % WHEEL_PALETTE.length];
    state.customCumItems.push({
        id: `cum_custom_${Date.now()}`,
        name: `Custom Finale #${count}`,
        desc: 'Complete your custom release challenge, then Cum chance resets to base.',
        weight: 3,
        enabled: true,
        color
    });
    saveState(state);
    renderSettingsPanels();
    showToast('Added custom Cum finale');
});

document.getElementById('cumSettingsContainer').addEventListener('click', (e) => {
    const btn = e.target.closest('.remove-cum-btn');
    if (!btn) return;
    syncAllDynamicInputsFromDOM();
    const idx = parseInt(btn.dataset.removeCumIdx, 10);
    state.customCumItems.splice(idx, 1);
    ensureAtLeastOneActive();
    saveState(state);
    renderSettingsPanels();
    showToast('Finale removed');
});

document.getElementById('addChastityTierBtn').addEventListener('click', () => {
    syncAllDynamicInputsFromDOM();
    const lastTier = state.chastityTiers[state.chastityTiers.length - 1];
    const nextHours = lastTier ? lastTier.hours + 6 : 24;
    const nextBonus = lastTier ? Math.min(100, lastTier.bonus + 5) : 15;
    const color = WHEEL_PALETTE[state.chastityTiers.length % WHEEL_PALETTE.length];

    state.chastityTiers.push({
        id: `c_${Date.now()}`,
        hours: nextHours,
        bonus: nextBonus,
        weight: 1,
        color
    });
    saveState(state);
    renderSettingsPanels();
    showToast(`Added ${nextHours}h tier`);
});

document.getElementById('chastitySettingsContainer').addEventListener('click', (e) => {
    const btn = e.target.closest('.remove-chastity-btn');
    if (!btn || state.chastityTiers.length <= 1) return;
    syncAllDynamicInputsFromDOM();
    const idx = parseInt(btn.dataset.removeChastityIdx, 10);
    state.chastityTiers.splice(idx, 1);
    saveState(state);
    renderSettingsPanels();
    showToast('Tier removed');
});

// TIME RANGE LISTENERS (Min - Max minutes)
const minMinutesInput = document.getElementById('minMinutesInput');
const maxMinutesInput = document.getElementById('maxMinutesInput');

minMinutesInput.addEventListener('input', () => {
    if (isSpinning) return;
    const raw = parseInt(minMinutesInput.value, 10);
    if (!isNaN(raw) && raw >= 1) {
        state.minMinutes = Math.min(300, raw);
        saveState(state);
        updateTimeFormulaLabel();
        drawWheel(noCumCanvas, noCumCtx, getNoCumSectors(state), rotNoCum, 10);
    }
});

minMinutesInput.addEventListener('blur', () => {
    let minVal = parseInt(minMinutesInput.value, 10);
    if (isNaN(minVal) || minVal < 1) minVal = 1;
    if (minVal > 300) minVal = 300;
    state.minMinutes = minVal;
    if (state.maxMinutes < minVal) {
        state.maxMinutes = minVal;
        maxMinutesInput.value = minVal;
    }
    minMinutesInput.value = minVal;
    saveState(state);
    updateTimeFormulaLabel();
    drawWheel(noCumCanvas, noCumCtx, getNoCumSectors(state), rotNoCum, 10);
});

maxMinutesInput.addEventListener('input', () => {
    if (isSpinning) return;
    const raw = parseInt(maxMinutesInput.value, 10);
    if (!isNaN(raw) && raw >= 1) {
        state.maxMinutes = Math.min(300, raw);
        saveState(state);
        updateTimeFormulaLabel();
        drawWheel(noCumCanvas, noCumCtx, getNoCumSectors(state), rotNoCum, 10);
    }
});

maxMinutesInput.addEventListener('blur', () => {
    let maxVal = parseInt(maxMinutesInput.value, 10);
    if (isNaN(maxVal) || maxVal < 1) maxVal = 1;
    if (maxVal > 300) maxVal = 300;
    state.maxMinutes = maxVal;
    if (state.minMinutes > maxVal) {
        state.minMinutes = maxVal;
        minMinutesInput.value = maxVal;
    }
    maxMinutesInput.value = maxVal;
    saveState(state);
    updateTimeFormulaLabel();
    drawWheel(noCumCanvas, noCumCtx, getNoCumSectors(state), rotNoCum, 10);
});

document.getElementById('failChastityToggleBtn').addEventListener('click', () => {
    if (isSpinning) return;
    state.failChastityAvailable = !state.failChastityAvailable;
    saveState(state);
    updateUI();
});

// Delegated toy toggle in NO CUM modal (all options toggleable, minimum 1 active)
document.getElementById('noCumToysGrid').addEventListener('click', (e) => {
    if (isSpinning) return;
    const builtInBtn = e.target.closest('.nocum-toy-btn');
    if (builtInBtn) {
        const key = builtInBtn.dataset.nocumToy;
        const nextVal = !state.noCumToys[key];
        if (!nextVal && getActiveNoCumCount() <= 1) {
            showToast('At least 1 activity must stay active!');
            return;
        }
        state.noCumToys[key] = nextVal;
        saveState(state);
        updateUI();
        return;
    }

    const customBtn = e.target.closest('.custom-nocum-toy-btn');
    if (customBtn) {
        const id = customBtn.dataset.customNocumId;
        const item = state.customNoCumItems.find(x => x.id === id);
        if (item) {
            const nextVal = !item.enabled;
            if (!nextVal && getActiveNoCumCount() <= 1) {
                showToast('At least 1 activity must stay active!');
                return;
            }
            item.enabled = nextVal;
            saveState(state);
            updateUI();
        }
    }
});

// Delegated finale toggle in CUM modal (all built-in + custom toggleable, minimum 1 active)
document.getElementById('cumToysGrid').addEventListener('click', (e) => {
    if (isSpinning) return;
    const builtInBtn = e.target.closest('.cum-toy-btn');
    if (builtInBtn) {
        const key = builtInBtn.dataset.cumToy;
        const curVal = key === 'ruined' ? state.cumToys.ruined !== false : !!state.cumToys[key];
        const nextVal = !curVal;
        if (!nextVal && getActiveCumCount() <= 1) {
            showToast('At least 1 finale must stay active!');
            return;
        }
        state.cumToys[key] = nextVal;
        saveState(state);
        updateUI();
        return;
    }

    const customBtn = e.target.closest('.custom-cum-toy-btn');
    if (customBtn) {
        const id = customBtn.dataset.customCumId;
        const item = state.customCumItems.find(x => x.id === id);
        if (item) {
            const nextVal = !item.enabled;
            if (!nextVal && getActiveCumCount() <= 1) {
                showToast('At least 1 finale must stay active!');
                return;
            }
            item.enabled = nextVal;
            saveState(state);
            updateUI();
        }
    }
});

// Tabs
const tabHistoryBtn = document.getElementById('tabHistoryBtn');
const tabSettingsBtn = document.getElementById('tabSettingsBtn');
const historyPanel = document.getElementById('historyPanel');
const settingsPanel = document.getElementById('settingsPanel');

tabHistoryBtn.addEventListener('click', () => {
    historyPanel.classList.remove('hidden');
    historyPanel.classList.add('flex');
    settingsPanel.classList.add('hidden');
    settingsPanel.classList.remove('flex');
    tabHistoryBtn.classList.add('bg-slate-800', 'text-white', 'shadow');
    tabHistoryBtn.classList.remove('text-slate-400');
    tabSettingsBtn.classList.remove('bg-slate-800', 'text-white', 'shadow');
    tabSettingsBtn.classList.add('text-slate-400');
});

tabSettingsBtn.addEventListener('click', () => {
    settingsPanel.classList.remove('hidden');
    settingsPanel.classList.add('flex');
    historyPanel.classList.add('hidden');
    historyPanel.classList.remove('flex');
    tabSettingsBtn.classList.add('bg-slate-800', 'text-white', 'shadow');
    tabSettingsBtn.classList.remove('text-slate-400');
    tabHistoryBtn.classList.remove('bg-slate-800', 'text-white', 'shadow');
    tabHistoryBtn.classList.add('text-slate-400');
});

// Save Settings
document.getElementById('saveSettingsBtn').addEventListener('click', () => {
    const base = parseInt(document.getElementById('baseChanceInput').value, 10) || 10;
    const jackass = parseInt(document.getElementById('jackassChanceInput').value, 10);
    const failKeep = parseInt(document.getElementById('failKeepRatioInput').value, 10);
    const sprint = parseInt(document.getElementById('sprintSecondsInput').value, 10) || 20;
    const ruinedW = parseInt(document.getElementById('cumRuinedWeightInput').value, 10);

    const fChastity = parseInt(document.getElementById('failChastityWtInput').value, 10) || 5;
    const fWipeout = parseInt(document.getElementById('failWipeoutWtInput').value, 10) || 3;
    const fMercy = parseInt(document.getElementById('failMercyWtInput').value, 10) || 2;

    state.baseChance = Math.min(90, Math.max(1, base));
    state.jackassChance = isNaN(jackass) ? 5 : Math.min(50, Math.max(0, jackass));
    state.failKeepRatio = isNaN(failKeep) ? 50 : failKeep;
    state.sprintSeconds = Math.min(120, Math.max(5, sprint));
    state.cumRuinedWeight = isNaN(ruinedW) ? 2 : Math.min(10, Math.max(0, ruinedW));

    state.failWeights.chastity = Math.min(10, Math.max(1, fChastity));
    state.failWeights.wipeout = Math.min(10, Math.max(1, fWipeout));
    state.failWeights.mercy = Math.min(10, Math.max(1, fMercy));

    syncAllDynamicInputsFromDOM();
    ensureAtLeastOneActive();

    if (state.currentCumChance < state.baseChance) {
        state.currentCumChance = state.baseChance;
    }
    const maxCum = 100 - state.jackassChance;
    if (state.currentCumChance > maxCum) {
        state.currentCumChance = maxCum;
    }

    saveState(state);
    updateUI();
    showToast('All settings saved!');
});

document.getElementById('resetDefaultsBtn').addEventListener('click', () => {
    openConfirm(
        'Restore Default Settings?',
        'All weights, timers, chastity tiers, and custom entries will reset to defaults. Current cycle progress stays intact.',
        () => {
            state.baseChance = 10;
            state.jackassChance = 5;
            state.failKeepRatio = 50;
            state.sprintSeconds = 20;
            state.cumRuinedWeight = 2;
            state.minMinutes = 3;
            state.maxMinutes = 15;
            state.failWeights = { ...defaultFailWeights };
            state.noCumConfig = JSON.parse(JSON.stringify(defaultNoCumConfig));
            state.cumConfig = JSON.parse(JSON.stringify(defaultCumConfig));
            state.customNoCumItems = [];
            state.customCumItems = [];
            state.chastityTiers = JSON.parse(JSON.stringify(defaultChastityTiers));
            ensureAtLeastOneActive();
            saveState(state);
            updateUI();
            showToast('Defaults restored');
        }
    );
});

document.getElementById('resetProgressBtn').addEventListener('click', () => {
    openConfirm(
        'Reset Current Cycle?',
        `Cum chance will reset to ${state.baseChance}%, and your days/sessions counters will zero out.`,
        () => {
            state.currentCumChance = state.baseChance;
            state.streak = 0;
            state.pendingTask = null;
            state.pendingSubWheel = null;
            state.pendingCumContext = null;
            state.failedTaskTitle = null;
            state.lastFullTimestamp = Date.now();
            closeAllModals();
            saveState(state);
            updateUI();
            showToast('Cycle restarted');
        }
    );
});

document.getElementById('clearHistoryBtn').addEventListener('click', () => {
    openConfirm('Clear Session Log?', 'All past log entries will be permanently deleted.', () => {
        state.history = [];
        state.totalSpins = 0;
        saveState(state);
        updateUI();
        showToast('Log cleared');
    });
});

document.getElementById('confirmCancelBtn').addEventListener('click', closeConfirm);
document.getElementById('confirmOkBtn').addEventListener('click', () => {
    if (confirmCallback) confirmCallback();
    closeConfirm();
});

window.addEventListener('resize', () => {
    drawWheel(mainCanvas, mainCtx, getMainSectors(state), rotMain, 12);
});

updateUI();
