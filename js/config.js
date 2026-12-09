export const STORAGE_KEY = 'edge_roulette_5wheel_v9';

export const WHEEL_PALETTE = [
    '#0d9488', '#0891b2', '#0284c7', '#2563eb', '#4f46e5',
    '#7c3aed', '#9333ea', '#db2777', '#e11d48', '#d97706', '#059669'
];

export const defaultNoCumConfig = {
    hand:        { name: '✋ Hand Edging', label: 'Hand', baseBonus: 6, weight: 5, color: '#2563eb' },
    masturbator: { name: '🔦 Masturbator', label: 'Sleeve', baseBonus: 10, weight: 4, color: '#7c3aed' },
    dildo:       { name: '🍆 Dildo Play', label: 'Dildo', baseBonus: 10, weight: 3, color: '#db2777' },
    chastity:    { name: '🔒 Chastity Lock', label: 'Chastity', baseBonus: 15, weight: 3, color: '#0d9488' },
    urethral:    { name: '🧪 Urethral Sound', label: 'Urethral', baseBonus: 16, weight: 2, color: '#4f46e5' }
};

export const defaultCumConfig = {
    hand:         { name: '🏆 Full · Hand', label: 'Full · Hand', weight: 4, color: '#10b981' },
    timer:        { name: '⏱️ Sprint Timer', label: 'Timer', weight: 2, color: '#0ea5e9' },
    masturbator:  { name: '🔥 Full · Masturbator', label: 'Masturbator', weight: 4, color: '#8b5cf6' },
    dildo:        { name: '💥 Full + Dildo', label: 'Full + Dildo', weight: 3, color: '#ec4899' },
    urethral:     { name: '🧪 Full + Urethral', label: 'Urethral', weight: 2, color: '#6366f1' },
    postChastity: { name: '🔒 Free Choice + Lock', label: 'Any + Lock', weight: 3, color: '#14b8a6' }
};

export const defaultChastityTiers = [
    { id: 'c1', hours: 1,  bonus: 12, weight: 5, color: '#0d9488' },
    { id: 'c2', hours: 2,  bonus: 15, weight: 4, color: '#0891b2' },
    { id: 'c3', hours: 4,  bonus: 18, weight: 3, color: '#0284c7' },
    { id: 'c4', hours: 8,  bonus: 24, weight: 2, color: '#2563eb' },
    { id: 'c5', hours: 12, bonus: 30, weight: 1, color: '#4f46e5' }
];

export const defaultFailWeights = {
    chastity: 5,
    wipeout: 3,
    mercy: 2
};

export const defaultState = {
    baseChance: 10,
    jackassChance: 5,
    failKeepRatio: 50,
    sprintSeconds: 20,
    cumRuinedWeight: 2,
    minMinutes: 3,
    maxMinutes: 15,
    currentCumChance: 10,
    streak: 0,
    totalSpins: 0,
    lastFullTimestamp: Date.now(),
    noCumToys: {
        hand: true,
        masturbator: true,
        dildo: false,
        chastity: true,
        urethral: false
    },
    cumToys: {
        hand: true,
        timer: true,
        masturbator: true,
        dildo: false,
        urethral: false,
        postChastity: true,
        ruined: true
    },
    failChastityAvailable: true,
    failWeights: { ...defaultFailWeights },
    noCumConfig: JSON.parse(JSON.stringify(defaultNoCumConfig)),
    cumConfig:   JSON.parse(JSON.stringify(defaultCumConfig)),
    customNoCumItems: [],
    customCumItems: [],
    chastityTiers: JSON.parse(JSON.stringify(defaultChastityTiers)),
    pendingTask: null,
    pendingSubWheel: null,
    pendingCumContext: null,
    failedTaskTitle: null,
    history: []
};

export function loadState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return JSON.parse(JSON.stringify(defaultState));
        const parsed = JSON.parse(raw);

        const mergedNoCum = JSON.parse(JSON.stringify(defaultNoCumConfig));
        if (parsed.noCumConfig) {
            Object.keys(mergedNoCum).forEach(k => {
                if (parsed.noCumConfig[k]) mergedNoCum[k] = { ...mergedNoCum[k], ...parsed.noCumConfig[k] };
            });
        }

        const mergedCum = JSON.parse(JSON.stringify(defaultCumConfig));
        if (parsed.cumConfig) {
            Object.keys(mergedCum).forEach(k => {
                if (parsed.cumConfig[k]) mergedCum[k] = { ...mergedCum[k], ...parsed.cumConfig[k] };
            });
        }

        const minMinutes = Math.max(1, Math.min(300, parseInt(parsed.minMinutes, 10) || 3));
        const rawMax = parsed.maxMinutes ?? parsed.availableMinutes ?? 15;
        const maxMinutes = Math.max(minMinutes, Math.min(300, parseInt(rawMax, 10) || 15));

        const mergedNoCumToys = { ...defaultState.noCumToys, ...(parsed.noCumToys || {}) };
        const mergedCumToys = { ...defaultState.cumToys, ...(parsed.cumToys || {}) };
        if (parsed.cumToys && typeof parsed.cumToys.chastity === 'boolean' && parsed.cumToys.postChastity === undefined) {
            mergedCumToys.postChastity = parsed.cumToys.chastity;
        }

        const customNoCumItems = Array.isArray(parsed.customNoCumItems)
            ? parsed.customNoCumItems.map(item => ({ ...item, enabled: item.enabled !== false }))
            : [];

        const customCumItems = Array.isArray(parsed.customCumItems)
            ? parsed.customCumItems.map(item => ({ ...item, enabled: item.enabled !== false }))
            : [];

        const hasAnyNoCum = Object.values(mergedNoCumToys).some(Boolean) || customNoCumItems.some(x => x.enabled);
        if (!hasAnyNoCum) mergedNoCumToys.hand = true;

        const ruinedW = parsed.cumRuinedWeight !== undefined ? parsed.cumRuinedWeight : defaultState.cumRuinedWeight;
        const hasAnyCum =
            mergedCumToys.hand ||
            mergedCumToys.timer ||
            mergedCumToys.masturbator ||
            mergedCumToys.dildo ||
            mergedCumToys.urethral ||
            mergedCumToys.postChastity ||
            (ruinedW > 0 && mergedCumToys.ruined) ||
            customCumItems.some(x => x.enabled);
        if (!hasAnyCum) mergedCumToys.hand = true;

        return {
            ...JSON.parse(JSON.stringify(defaultState)),
            ...parsed,
            minMinutes,
            maxMinutes,
            noCumToys: mergedNoCumToys,
            cumToys: mergedCumToys,
            failWeights: { ...defaultFailWeights, ...(parsed.failWeights || {}) },
            noCumConfig: mergedNoCum,
            cumConfig: mergedCum,
            customNoCumItems,
            customCumItems,
            chastityTiers: Array.isArray(parsed.chastityTiers) && parsed.chastityTiers.length
                ? parsed.chastityTiers
                : JSON.parse(JSON.stringify(defaultChastityTiers))
        };
    } catch (e) {
        return JSON.parse(JSON.stringify(defaultState));
    }
}

export function saveState(state) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
        console.error(e);
    }
}
