export function calcReducedChance(state, current) {
    const kept = Math.round(current * (state.failKeepRatio / 100));
    return Math.max(state.baseChance, kept);
}

export function buildDynamicTimeTiers(rawMin, rawMax) {
    const step = 2;
    const minMins = Math.max(1, Math.min(300, parseInt(rawMin, 10) || 3));
    const maxMins = Math.max(minMins, Math.min(300, parseInt(rawMax, 10) || 15));

    const durations = [];
    for (let m = minMins; m <= maxMins; m += step) {
        durations.push(m);
    }
    if (!durations.length) durations.push(minMins);

    const n = durations.length;
    return durations.map((mins, idx) => {
        const progress = n === 1 ? 0 : idx / (n - 1);
        const weightMult = 1.0 - 0.75 * progress;
        const bonusAdd = Math.round(Math.max(0, mins - 3) / 3);
        return { mins, weightMult, bonusAdd };
    });
}

export function getMainSectors(state) {
    const cum = Math.min(100, Math.max(0, state.currentCumChance));
    const remaining = Math.max(0, 100 - cum);
    const jackass = Math.min(remaining, Math.max(0, state.jackassChance));
    const noCum = Math.max(0, remaining - jackass);

    const sectors = [];
    if (cum > 0) sectors.push({ id: 'cum', label: `CUM (${cum}%)`, weight: cum, color: '#f59e0b' });
    if (noCum > 0) sectors.push({ id: 'nocum', label: `NO CUM (${noCum}%)`, weight: noCum, color: '#2563eb' });
    if (jackass > 0) sectors.push({ id: 'jackass', label: `JACKASSPOT (${jackass}%)`, weight: jackass, color: '#e11d48' });
    return sectors;
}

export function getNoCumSectors(state) {
    const tiers = buildDynamicTimeTiers(state.minMinutes, state.maxMinutes);
    const totalTierMult = tiers.reduce((acc, t) => acc + t.weightMult, 0);

    const activeTimedKeys = [];
    if (state.noCumToys.hand) activeTimedKeys.push('hand');
    if (state.noCumToys.masturbator) activeTimedKeys.push('masturbator');
    if (state.noCumToys.dildo) activeTimedKeys.push('dildo');
    if (state.noCumToys.urethral) activeTimedKeys.push('urethral');

    const sectors = [];

    // Built-in timed activities (all optional)
    activeTimedKeys.forEach(key => {
        const cfg = state.noCumConfig[key];
        const categoryWeight = Math.max(1, cfg.weight);

        tiers.forEach(tier => {
            const weight = categoryWeight * (tier.weightMult / totalTierMult);
            const bonus = Math.max(1, cfg.baseBonus + tier.bonusAdd);

            const descMap = {
                hand: `Edge with your hand for ${tier.mins} minutes right to the brink, then stop and walk away without releasing.`,
                masturbator: `Stimulate in your masturbator for ${tier.mins} minutes without cumming. Higher bonus for intense stimulation.`,
                dildo: `Use your dildo for ${tier.mins} minutes (hands-free prostate edging or combined with hand, strictly no release).`,
                urethral: `Unrushed ${tier.mins}-minute session with sterile urethral sound/plug and plenty of lube. Edge to the limit, remove, and stop.`
            };

            sectors.push({
                id: `${key}_${tier.mins}`,
                isChastityTrigger: false,
                label: `${cfg.label} · ${tier.mins}m`,
                title: `${cfg.label} · ${tier.mins} min`,
                desc: descMap[key],
                bonus,
                weight,
                color: cfg.color
            });
        });
    });

    // Custom user-added NO CUM activities (optional, scaled across Min–Max tiers)
    (state.customNoCumItems || []).forEach(item => {
        if (!item.enabled) return;
        const categoryWeight = Math.max(1, item.weight || 3);
        const cleanName = (item.name || 'Custom').trim();

        tiers.forEach(tier => {
            const weight = categoryWeight * (tier.weightMult / totalTierMult);
            const bonus = Math.max(1, (item.baseBonus || 10) + tier.bonusAdd);

            sectors.push({
                id: `${item.id}_${tier.mins}`,
                isChastityTrigger: false,
                label: `${cleanName} · ${tier.mins}m`,
                title: `${cleanName} · ${tier.mins} min`,
                desc: `Custom session (${cleanName}) for ${tier.mins} minutes right to the brink, then stop without releasing.`,
                bonus,
                weight,
                color: item.color || '#0284c7'
            });
        });
    });

    // Built-in Chastity Lock trigger (optional)
    if (state.noCumToys.chastity) {
        const cfg = state.noCumConfig.chastity;
        sectors.push({
            id: 'chastity_trigger',
            isChastityTrigger: true,
            label: '🔒 Chastity Wheel',
            title: '🔒 Chastity Lockup',
            desc: 'Spin the Chastity Wheel to determine your lockup sentence.',
            bonus: cfg.baseBonus,
            weight: Math.max(1, cfg.weight),
            color: cfg.color
        });
    }

    // Safety fallback so wheel is never empty
    if (!sectors.length) {
        const cfg = state.noCumConfig.hand;
        const tier = tiers[0];
        sectors.push({
            id: `hand_${tier.mins}`,
            isChastityTrigger: false,
            label: `${cfg.label} · ${tier.mins}m`,
            title: `${cfg.label} · ${tier.mins} min`,
            desc: `Edge with your hand for ${tier.mins} minutes right to the brink, then stop and walk away without releasing.`,
            bonus: Math.max(1, cfg.baseBonus + tier.bonusAdd),
            weight: 1,
            color: cfg.color
        });
    }

    return sectors;
}

export function getCumSectors(state) {
    const sec = state.sprintSeconds || 20;
    const sectors = [];

    if (state.cumToys.hand) {
        sectors.push({
            id: 'hand',
            label: state.cumConfig.hand.label,
            title: '🏆 Full Release (Hand)',
            desc: 'Earned full orgasm with zero restrictions. Cum chance resets to base afterward.',
            weight: Math.max(1, state.cumConfig.hand.weight),
            color: state.cumConfig.hand.color,
            resetType: 'full'
        });
    }

    if (state.cumToys.timer) {
        sectors.push({
            id: 'timer',
            label: `Sprint ${sec}s`,
            title: `⏱️ Sprint Finale (${sec} sec)`,
            desc: `You have ${sec} seconds once you hit the edge to finish completely, or lose your chance.`,
            weight: Math.max(1, state.cumConfig.timer.weight),
            color: state.cumConfig.timer.color,
            resetType: 'full'
        });
    }

    if (state.cumToys.masturbator) {
        sectors.push({
            id: 'masturbator',
            label: state.cumConfig.masturbator.label,
            title: '🔥 Jackpot: Masturbator Finale',
            desc: 'Top-tier reward — full unrestricted release inside your masturbator!',
            weight: Math.max(1, state.cumConfig.masturbator.weight),
            color: state.cumConfig.masturbator.color,
            resetType: 'full'
        });
    }

    if (state.cumToys.dildo) {
        sectors.push({
            id: 'dildo',
            label: state.cumConfig.dildo.label,
            title: '💥 Dual Finale (+Prostate)',
            desc: 'Full orgasm with dildo stimulation for maximum intensity.',
            weight: Math.max(1, state.cumConfig.dildo.weight),
            color: state.cumConfig.dildo.color,
            resetType: 'full'
        });
    }

    if (state.cumToys.urethral) {
        sectors.push({
            id: 'urethral',
            label: state.cumConfig.urethral.label,
            title: '🧪 Urethral Finale',
            desc: 'Full release with a safe hollow urethral sound/toy (or immediately after withdrawal).',
            weight: Math.max(1, state.cumConfig.urethral.weight),
            color: state.cumConfig.urethral.color,
            resetType: 'full'
        });
    }

    if (state.cumToys.postChastity) {
        sectors.push({
            id: 'postChastity',
            label: '🔒 Any + Lock Wheel',
            title: '🔒 Free Choice + Chastity Lock',
            desc: 'Cum however you want right now — then spin the Chastity Wheel to see how long you lock yourself up afterward!',
            weight: Math.max(1, state.cumConfig.postChastity.weight),
            color: state.cumConfig.postChastity.color,
            resetType: 'full_chastity'
        });
    }

    // Custom user-added CUM Finales (optional via item.enabled)
    (state.customCumItems || []).forEach(item => {
        if (!item.enabled) return;
        const cleanName = (item.name || 'Custom Finale').trim();
        sectors.push({
            id: item.id,
            label: cleanName,
            title: `✨ ${cleanName}`,
            desc: (item.desc || 'Custom finale reward! Complete according to your rule, then Cum chance resets to base.').trim(),
            weight: Math.max(1, item.weight || 3),
            color: item.color || '#10b981',
            resetType: 'full'
        });
    });

    if (state.cumRuinedWeight > 0 && state.cumToys.ruined !== false) {
        sectors.push({
            id: 'ruined',
            label: 'RUINED',
            title: '💔 Ruined Orgasm',
            desc: `Pull your hand/toy away a split second before ejaculation. Because it's ruined, you keep ${state.failKeepRatio}% of your accumulated Cum chance.`,
            weight: state.cumRuinedWeight,
            color: '#e11d48',
            resetType: 'partial'
        });
    }

    // Safety fallback so wheel is never empty
    if (!sectors.length) {
        sectors.push({
            id: 'hand',
            label: state.cumConfig.hand.label,
            title: '🏆 Full Release (Hand)',
            desc: 'Earned full orgasm with zero restrictions. Cum chance resets to base afterward.',
            weight: 1,
            color: state.cumConfig.hand.color,
            resetType: 'full'
        });
    }

    return sectors;
}

export function getChastitySectors(state, mode) {
    return state.chastityTiers.map(t => {
        if (mode === 'cum') {
            return {
                id: t.id,
                hours: t.hours,
                bonus: 0,
                label: `${t.hours} hrs`,
                title: `🔒 ${t.hours}-Hour Post-Release Lock`,
                desc: `After finishing however you want, lock yourself in chastity for ${t.hours} hours.`,
                weight: Math.max(1, t.weight),
                color: t.color
            };
        }
        if (mode === 'penalty') {
            return {
                id: t.id,
                hours: t.hours,
                bonus: 0,
                label: `${t.hours}h Penalty`,
                title: `🔒 ${t.hours}-Hour Penalty Lockup`,
                desc: `Serve a ${t.hours}-hour chastity sentence for losing control (+0% bonus). You cannot spin again until unlocked.`,
                weight: Math.max(1, t.weight),
                color: t.color
            };
        }
        return {
            id: t.id,
            hours: t.hours,
            bonus: t.bonus,
            label: `${t.hours}h (+${t.bonus}%)`,
            title: `🔒 ${t.hours}-Hour Chastity Lock`,
            desc: `Lock yourself in chastity for ${t.hours} hours with zero touching. Earns +${t.bonus}% toward your next Cum roll.`,
            weight: Math.max(1, t.weight),
            color: t.color
        };
    });
}

export function getFailSectors(state) {
    const w = state.failWeights;
    const sectors = [];
    const partialChance = calcReducedChance(state, state.currentCumChance);

    if (state.failChastityAvailable) {
        sectors.push({
            id: 'chastity_penalty',
            label: '🔒 Chastity Penalty',
            title: '🔒 Chastity Penalty + Spin',
            desc: `Cum chance drops from ${state.currentCumChance}% to ${partialChance}% (keeps ${state.failKeepRatio}%), AND you must spin the Chastity Wheel to serve a lockup sentence!`,
            weight: Math.max(1, w.chastity),
            color: '#0d9488'
        });
    }

    sectors.push({
        id: 'wipeout',
        label: '💀 Hard Wipeout',
        title: '💀 Hard Wipeout (Full Reset)',
        desc: `Brutal punishment! No chastity lock, but your Cum chance crashes all the way back down to base ${state.baseChance}%.`,
        weight: Math.max(1, w.wipeout),
        color: '#e11d48'
    });

    sectors.push({
        id: 'mercy',
        label: '🍀 Mercy (No Loss)',
        title: '🍀 Mercy · Second Chance',
        desc: `You got lucky! Your Cum chance stays frozen at ${state.currentCumChance}% (no penalty drop, no +bonus gained).`,
        weight: Math.max(1, w.mercy),
        color: '#10b981'
    });

    return sectors;
}

export function drawWheel(targetCanvas, targetCtx, sectors, rotationRad, fontSize = 12) {
    const size = targetCanvas.clientWidth;
    if (!size) return;
    const dpr = window.devicePixelRatio || 1;
    if (targetCanvas.width !== size * dpr) {
        targetCanvas.width = size * dpr;
        targetCanvas.height = size * dpr;
    }
    targetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const center = size / 2;
    const radius = center - 5;
    targetCtx.clearRect(0, 0, size, size);

    const totalWeight = sectors.reduce((sum, s) => sum + s.weight, 0);
    let currentAngle = rotationRad - Math.PI / 2;

    sectors.forEach(sector => {
        const ratio = sector.weight / totalWeight;
        const arc = ratio * Math.PI * 2;
        const endAngle = currentAngle + arc;

        targetCtx.beginPath();
        targetCtx.moveTo(center, center);
        targetCtx.arc(center, center, radius, currentAngle, endAngle);
        targetCtx.closePath();
        targetCtx.fillStyle = sector.color;
        targetCtx.fill();

        if (ratio < 0.999) {
            targetCtx.lineWidth = ratio < 0.03 ? 1 : 2;
            targetCtx.strokeStyle = '#090d16';
            targetCtx.stroke();
        }

        if (ratio >= 0.032) {
            targetCtx.save();
            const midAngle = currentAngle + arc / 2;
            targetCtx.translate(center, center);
            targetCtx.rotate(midAngle);

            targetCtx.textAlign = 'right';
            targetCtx.textBaseline = 'middle';
            targetCtx.fillStyle = '#ffffff';
            const dynamicFont = ratio < 0.05 ? Math.max(8, fontSize - 2) : fontSize;
            targetCtx.font = `800 ${dynamicFont}px Inter, sans-serif`;
            targetCtx.shadowColor = 'rgba(0, 0, 0, 0.85)';
            targetCtx.shadowBlur = 4;

            const maxTextWidth = radius - 46;
            let text = sector.label;
            if (targetCtx.measureText(text).width > maxTextWidth) {
                while (text.length > 3 && targetCtx.measureText(text + '…').width > maxTextWidth) {
                    text = text.slice(0, -1);
                }
                text += '…';
            }
            targetCtx.fillText(text, radius - 10, 0);
            targetCtx.restore();
        }

        currentAngle = endAngle;
    });

    targetCtx.beginPath();
    targetCtx.arc(center, center, radius, 0, Math.PI * 2);
    targetCtx.lineWidth = 5;
    targetCtx.strokeStyle = '#1e293b';
    targetCtx.stroke();
}
